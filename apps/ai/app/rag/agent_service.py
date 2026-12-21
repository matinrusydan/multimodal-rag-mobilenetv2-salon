"""AgentService — agent admin: RAG (katalog dari DB) + tool-call data live (Gemini).

Alur:
  1. Embed pertanyaan -> retrieve dokumen katalog dari ChromaDB (konteks semantik).
  2. Kirim ke Gemini dengan `tools` (function declarations). Gemini dapat:
     - memanggil tool (get_services_summary / get_revenue_summary / get_reservations_stats)
       untuk angka live, lalu menjawab;
     - atau menjawab langsung dari konteks katalog.
  3. Fallback offline bila Gemini tidak tersedia: bangun jawaban dari konteks + tool dasar.

RBAC: `auth` (dari Express) diteruskan; tool yang butuh izin bisa dijaga di sini.
"""

from __future__ import annotations

import asyncio
import json
import logging
import os

from app.config import settings
from app.rag.agent_tools import TOOL_DECLARATIONS, execute_tool
from app.rag.embedding import embed
from app.rag.rag_service import extract_text
from app.rag.retriever import Retriever
from app.rag.vector_store import AGENT_TOPICS
from app.settings_loader import gemini_api_key

logger = logging.getLogger(__name__)

SYSTEM_INSTRUCTION = (
    "Anda adalah asisten agent ADMIN untuk sebuah salon. Anda membantu pemilik/staf admin "
    "menjawab pertanyaan operasional: layanan yang tersedia, harga, pemasukan, dan reservasi.\n"
    "ATURAN:\n"
    "- Untuk angka/data terbaru (pemasukan, jumlah reservasi, daftar layanan terkini), "
    "WAJIB memanggil tool yang sesuai, jangan menebak.\n"
    "- Untuk pertanyaan konsep/umum, gunakan KONTEKS katalog yang diberikan.\n"
    "- Jawab ringkas, dalam Bahasa Indonesia, dengan angka yang jelas (format Rupiah bila uang).\n"
    "- Bila data kosong/tidak tersedia, katakan jujur. Jangan mengarang angka."
)


def _format_rupiah(value: float | None) -> str:
    if value is None:
        return "-"
    return f"Rp{int(value):,}".replace(",", ".")


class AgentService:
    def __init__(self) -> None:
        self.top_k = settings.rag_top_k
        # Agent memakai koleksi katalog + KB (AGENT_TOPICS), bukan retriever publik.
        self.retriever = Retriever(topics=list(AGENT_TOPICS))

    async def _retrieve_context(self, query: str) -> list[str]:
        try:
            if settings.rag_retrieval_provider in {"bm25", "bm25_source_balanced"}:
                from app.rag.bm25_retrieval import retrieve
                from app.rag.corpus_loader import load_corpus

                corpus: list[dict] = []
                corpus_path = (
                    settings.rag_runtime_corpus_file or settings.rag_corpus_file
                )
                try:
                    corpus = load_corpus(
                        corpus_path,
                        require_manifest=settings.rag_runtime_corpus_file is not None,
                    )
                    if settings.rag_live_services:
                        corpus = [d for d in corpus if d.get("source_type") != "db"]
                except Exception as exc:
                    logger.warning(
                        "retrieve korpus gagal (%s)",
                        type(exc).__name__,
                    )
                    corpus = []

                if settings.rag_live_services:
                    from app.rag.live_services import load_services

                    try:
                        corpus.extend(await load_services())
                    except Exception as exc:
                        logger.warning(
                            "retrieve layanan live gagal (%s)",
                            type(exc).__name__,
                        )

                if not corpus:
                    return []
                docs = retrieve(query, self.top_k, corpus=corpus)
                return [d.snippet or "" for d in docs if d.snippet]
            embedding = (await embed([query]))[0]
            docs = await self.retriever.retrieve(embedding, top_k=self.top_k)
            return [d.snippet or "" for d in docs if d.snippet]
        except Exception as exc:
            logger.warning("retrieve katalog gagal: %s", exc)
            return []

    async def _generate_gemini_turn(
        self, client, models: list[str], contents, config, per_turn_timeout: float
    ):
        """Race configured Gemini models in parallel so a stalled model never causes 504."""

        async def _call_one(model_name: str):
            try:
                resp = await asyncio.wait_for(
                    client.aio.models.generate_content(
                        model=model_name, contents=contents, config=config
                    ),
                    timeout=per_turn_timeout,
                )
                return model_name, resp, None
            except Exception as exc:  # noqa: BLE001
                return model_name, None, exc

        tasks = [asyncio.create_task(_call_one(m)) for m in models[:4]]
        last_exc: Exception | None = None
        try:
            for coro in asyncio.as_completed(tasks):
                model_name, resp, exc = await coro
                if (
                    exc is None
                    and resp is not None
                    and getattr(resp, "candidates", None)
                ):
                    if model_name != settings.llm_model:
                        logger.info("Agent LLM fallback dipakai (race): %s", model_name)
                    return resp
                if exc is not None:
                    last_exc = exc
                    logger.warning(
                        "Agent LLM gagal model=%s: %s",
                        model_name,
                        type(exc).__name__,
                    )
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()

        if last_exc is not None:
            raise last_exc
        raise RuntimeError("Semua model Gemini agent gagal merespons")

    async def _call_gemini_with_tools(
        self, query: str, context: list[str], history: list[dict]
    ) -> dict:
        """Satu arah: kirim + jalankan tool-call hingga jumlah iterasi terbatas."""
        from google import genai
        from google.genai import types

        try:
            client = genai.Client(
                api_key=gemini_api_key(),
                http_options=types.HttpOptions(
                    retry_options=types.HttpRetryOptions(attempts=1)
                ),
            )
        except Exception:  # noqa: BLE001
            client = genai.Client(api_key=gemini_api_key())

        ctx_block = (
            "\n\n".join(f"- {c}" for c in context)
            if context
            else "(tidak ada konteks katalog)"
        )
        system_instruction = f"{SYSTEM_INSTRUCTION}\n\nKONTEKS KATALOG:\n{ctx_block}"

        contents: list[types.Content] = []
        for h in history[-8:]:
            role = "user" if h.get("role") == "user" else "model"
            contents.append(
                types.Content(role=role, parts=[types.Part(text=h.get("content", ""))])
            )
        contents.append(types.Content(role="user", parts=[types.Part(text=query)]))

        tools = [
            types.Tool(
                function_declarations=[
                    types.FunctionDeclaration(**decl) for decl in TOOL_DECLARATIONS
                ]
            )
        ]
        cfg_kwargs = {
            "system_instruction": system_instruction,
            "temperature": 0.3,
            "max_output_tokens": 1000,
            "tools": tools,
        }
        try:
            config = types.GenerateContentConfig(
                thinking_config=types.ThinkingConfig(thinking_budget=0),
                **cfg_kwargs,
            )
        except Exception:  # noqa: BLE001
            config = types.GenerateContentConfig(**cfg_kwargs)

        models = list(
            dict.fromkeys([settings.llm_model, *settings.llm_fallback_models])
        )
        per_turn_timeout = float(os.getenv("AI_AGENT_TURN_TIMEOUT_SECONDS", "20"))

        tool_trace: list[dict] = []
        for _ in range(5):  # batas iterasi tool-call
            response = await self._generate_gemini_turn(
                client, models, contents, config, per_turn_timeout
            )
            candidate = response.candidates[0]
            parts = candidate.content.parts if candidate.content else []

            calls = [
                p.function_call for p in parts if getattr(p, "function_call", None)
            ]
            if not calls:
                reply = extract_text(response)
                if not reply:
                    raise RuntimeError("Gemini agent mengembalikan jawaban kosong")
                return {"reply": reply, "tool_trace": tool_trace}

            # echo model turn, lalu jawab tiap tool-call
            contents.append(candidate.content)
            for call in calls:
                args = dict(call.args) if call.args else {}
                result = await execute_tool(call.name, args)
                tool_trace.append(
                    {"tool": call.name, "args": args, "ok": result.get("ok", False)}
                )
                contents.append(
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_function_response(
                                name=call.name, response=result
                            )
                        ],
                    )
                )

        return {
            "reply": "(agent berhenti: terlalu banyak langkah tool)",
            "tool_trace": tool_trace,
        }

    async def _call_chatgpt_with_tools(self, query, context, history):
        from app.rag import chatgpt_plan

        inputs = [
            {
                "role": "system",
                "content": SYSTEM_INSTRUCTION
                + "\nKONTEKS KATALOG (dapat berupa snapshot; angka live harus memakai tool):\n"
                + "\n".join(context),
            }
        ]
        inputs += [
            {
                "role": "user" if h.get("role") == "user" else "assistant",
                "content": str(h.get("content", "")),
            }
            for h in history[-8:]
        ]
        inputs.append({"role": "user", "content": query})
        tools = [
            {"type": "function", **declaration, "strict": False}
            for declaration in TOOL_DECLARATIONS
        ]
        trace = []
        for _ in range(5):
            response = await chatgpt_plan.response(inputs, tools=tools, max_tokens=1000)
            calls = [
                item
                for item in response.get("output", [])
                if item.get("type") == "function_call"
            ]
            if not calls:
                reply = chatgpt_plan.output_text(response)
                if not reply:
                    raise RuntimeError("ChatGPT agent returned no answer")
                return {"reply": reply, "tool_trace": trace}
            inputs.extend(response["output"])
            for call in calls:
                args = json.loads(call["arguments"])
                if not isinstance(args, dict):
                    raise ValueError("Tool arguments must be an object")
                result = await execute_tool(call["name"], args)
                trace.append({"tool": call["name"], "args": args, "result": result})
                inputs.append(
                    {
                        "type": "function_call_output",
                        "call_id": call["call_id"],
                        "output": json.dumps(result, ensure_ascii=False),
                    }
                )
        raise RuntimeError("ChatGPT agent exceeded tool-call limit")

    async def _call_openai_compatible_with_tools(
        self, query: str, context: list[str], history: list[dict]
    ) -> dict:
        from app.rag import openai_compatible

        ctx_block = "\n".join(context) if context else "(tidak ada konteks katalog)"
        messages: list[dict] = [
            {
                "role": "system",
                "content": (
                    SYSTEM_INSTRUCTION
                    + "\nKONTEKS KATALOG (dapat berupa snapshot; angka live harus memakai tool):\n"
                    + ctx_block
                ),
            }
        ]
        for h in history[-8:]:
            role = "user" if h.get("role") == "user" else "assistant"
            messages.append({"role": role, "content": str(h.get("content", ""))})
        messages.append({"role": "user", "content": query})

        tools = [{"type": "function", "function": decl} for decl in TOOL_DECLARATIONS]
        tool_trace: list[dict] = []
        for _ in range(5):
            message = await openai_compatible.chat_completion(
                messages, tools=tools, max_tokens=1000, temperature=0.3
            )
            calls = message.get("tool_calls") or []
            if not calls:
                reply = openai_compatible.extract_message_content(message).strip()
                if not reply:
                    raise RuntimeError("OpenAI-compatible agent returned no answer")
                return {"reply": reply, "tool_trace": tool_trace}

            assistant_msg: dict = {
                "role": "assistant",
                "content": message.get("content") or "",
                "tool_calls": calls,
            }
            if "extra_content" in message:
                assistant_msg["extra_content"] = message["extra_content"]
            messages.append(assistant_msg)
            for call in calls:
                fn = call.get("function") or {}
                name = fn.get("name", "")
                raw_args = fn.get("arguments") or "{}"
                args = json.loads(raw_args) if isinstance(raw_args, str) else raw_args
                if not isinstance(args, dict):
                    raise ValueError("Tool arguments must be an object")
                result = await execute_tool(name, args)
                tool_trace.append({"tool": name, "args": args, "result": result})
                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": call.get("id", ""),
                        "content": json.dumps(result, ensure_ascii=False),
                    }
                )
        raise RuntimeError("OpenAI-compatible agent exceeded tool-call limit")

    def _offline_reply(self, query: str, context: list[str]) -> str:
        if context:
            return (
                "(Mode offline — tanpa generasi LLM.) Berikut konteks katalog yang relevan:\n\n"
                + "\n".join(f"- {c}" for c in context[:5])
            )
        return (
            "(Mode offline — tanpa generasi LLM.) Tidak ada konteks katalog tersedia."
        )

    async def answer(
        self,
        query: str,
        auth: dict | None = None,
        history: list[dict] | None = None,
        context_id: str | None = None,
    ) -> dict:
        history = history or []
        context = await self._retrieve_context(query)

        if settings.ai_llm_provider == "chatgpt":
            from app.rag import chatgpt_plan

            is_local = not chatgpt_plan.available()
        elif settings.ai_llm_provider == "openai_compatible":
            from app.rag import openai_compatible

            is_local = not openai_compatible.available()
        else:
            is_local = settings.ai_llm_provider != "gemini" or not gemini_api_key()
        tool_trace: list[dict] = []

        if is_local:
            reply = self._offline_reply(query, context)
        else:
            agent_deadline = min(float(settings.rag_generation_timeout_seconds), 45.0)
            try:
                if settings.ai_llm_provider == "chatgpt":
                    coro = self._call_chatgpt_with_tools(query, context, history)
                elif settings.ai_llm_provider == "openai_compatible":
                    coro = self._call_openai_compatible_with_tools(
                        query, context, history
                    )
                else:
                    coro = self._call_gemini_with_tools(query, context, history)
                out = await asyncio.wait_for(coro, timeout=agent_deadline)
                reply = out["reply"]
                tool_trace = out.get("tool_trace", [])
            except Exception as exc:  # noqa: BLE001
                logger.warning(
                    "LLM agent gagal (%s: %s); fallback offline",
                    type(exc).__name__,
                    str(exc)[:180],
                )
                reply = self._offline_reply(query, context)

        sources = [{"file": "katalog", "snippet": c} for c in context[:5]]
        return {
            "reply": reply,
            "sources": sources,
            "toolTrace": tool_trace,
            "contextId": context_id,
        }


agent_service = AgentService()
