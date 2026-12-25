"""Read-only catalog operations, separate from ranked document retrieval."""
import hashlib
import json
import re
from decimal import Decimal

from app.rag.answer_policy import source_payload
from app.rag.retriever import RetrievedDoc
from app.rag.service_matching import everyday_label,match_services,remove_service_words

MONEY = r'(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)(?:\s*(ribu|rb|k|juta|jt)\b)?'
CARE = re.compile(r'bagaimana|mengapa|kenapa|cara\b|kondisioner|conditioner|sampo|shampoo|keramas|kering|rusak|rontok|ketombe|perih|resep|obat')


def rupiah(value):
    return 'Rp' + f'{value:,}'.replace(',', '.')


def amount(number, unit):
    if unit:
        normalized = number.replace('.', '') if re.fullmatch(r'\d{1,3}(?:\.\d{3})+', number) else number.replace(',', '.')
        value = Decimal(normalized) * (1000000 if unit in {'juta', 'jt'} else 1000)
    else:
        if re.fullmatch(r'\d{1,3}(?:[.,]\d{3})+', number):
            number = number.replace('.', '').replace(',', '')
        value = Decimal(number)
    if value < 0 or value != value.to_integral_value():
        raise ValueError('Price must be whole rupiah')
    return int(value)


def parse_catalog_query(query):
    text = ' '.join(query.casefold().split()).rstrip('?.!')
    if not re.search(r'\b(layanan|treatment|perawatan|katalog)\b', text) or CARE.search(text):
        return None
    if re.search(r'promo|diskon|kemarin|histori|sebelum|dulu', text):
        return None
    comparison = r'di\s*bawah|kurang dari|di\s*atas|lebih dari|maksimal|minimal|setidaknya|antara|hingga|sampai|[<>]'
    bulk = re.search(r'semua|seluruh|daftar|apa saja|layanan apa|jumlah|berapa banyak|berapa layanan|termurah|termahal|paling murah|paling mahal|urutkan', text)
    has_filter = re.search(comparison, text)
    if not bulk and not has_filter:
        return None
    plan = {'kind':'count' if re.search(r'jumlah|berapa banyak|berapa layanan',text) else 'list',
            'filters':[], 'order':'id', 'extreme':None}
    if re.search(r'termurah|paling murah', text):
        plan.update(order='price_asc', extreme='min')
    elif re.search(r'termahal|paling mahal', text):
        plan.update(order='price_desc', extreme='max')
    elif 'urutkan' in text:
        plan['order'] = 'price_desc' if re.search(r'tertinggi|mahal|menurun|turun',text) else 'price_asc'
    if has_filter:
        # Unsupported negation is clarified rather than silently inverted.
        if re.search(r'\b(tidak|bukan|kecuali|atau)\b',text):
            return {'kind':'clarify_filter'}
        if re.search(MONEY+r'\s*(?:menit|jam)\b',text):
            return None  # Never interpret a duration threshold as rupiah.
        ranges = re.search(r'antara\s+'+MONEY+r'\s+(?:dan|sampai|hingga)\s+'+MONEY,text)
        try:
            if ranges:
                low, high = amount(*ranges.groups()[:2]), amount(*ranges.groups()[2:])
                if low > high:
                    return {'kind':'clarify_filter'}
                plan['filters'] = [('ge',low),('le',high)]
            else:
                operators=r'<=|>=|<|>|maksimal|hingga|sampai(?: dengan)?|minimal|setidaknya|di\s*bawah|kurang dari|di\s*atas|lebih dari'
                starts=[]
                for match in re.finditer('('+operators+r')\s*'+MONEY,text):
                    starts.append(match.start())
                    operator=match.group(1)
                    if re.fullmatch(r'maksimal|hingga|sampai(?: dengan)?|<=',operator): key='le'
                    elif re.fullmatch(r'minimal|setidaknya|>=',operator): key='ge'
                    elif re.fullmatch(r'di\s*bawah|kurang dari|<',operator): key='lt'
                    else: key='gt'
                    plan['filters'].append((key,amount(*match.groups()[1:])))
                if not plan['filters'] or any(m.start() not in starts for m in re.finditer(operators,text)):
                    return {'kind':'clarify_filter'}
        except Exception as exc:
            if not isinstance(exc,(ValueError,ArithmeticError)):
                raise
            return {'kind':'clarify_filter'}
    elif re.search(r'\d',text):
        # Bare numbers may mean budget, duration, or result count. Do not guess.
        return {'kind':'clarify_filter'}
    return plan


def catalog_answer(query, corpus, *, mode='snapshot'):
    plan = parse_catalog_query(query)
    records = [d for d in corpus if d['source_type']=='db']
    named=match_services(query,records)
    text=query.casefold()
    history=bool(re.search(r'histori|riwayat|kemarin|sebelumnya|sebelum berubah|bulan lalu|minggu lalu|harga lama',text))
    promotion=bool(re.search(r'\b(promo|diskon)\b',text))
    quote=bool(named and re.search(r'\bmasih\b',text) and re.search(r'\d',text))
    if not CARE.search(text) and (promotion or quote or (history and re.search(r'harga|biaya|tarif',text))):
        docs=[RetrievedDoc(id=d['id'],file=d['file'],section=d['section'],snippet=d['text'],
                           metadata={k:v for k,v in d.items() if k not in {'text','fields'}}) for d in named]
        lines=[]
        if mode!='unavailable':
            for i,d in enumerate(named,1):
                lines.append(f"- Harga **{d['fields']['name']}**: **{rupiah(d['fields']['price'])}**. [{i}]")
        if history or quote:lines.append('Saya tidak punya catatan harga lama, jadi harga sebelumnya dan alasan perubahannya belum bisa saya pastikan.')
        if promotion or quote:lines.append('Saya belum punya info promo atau diskon yang sedang berjalan.')
        lines.append('Untuk kepastiannya, tanyakan langsung ke TIEN SALON.')
        if mode=='snapshot':lines.append('Harga yang ditampilkan berasal dari snapshot penelitian, bukan konfirmasi harga terkini.')
        if mode=='unavailable':lines.insert(0,'Daftar harga sedang tidak bisa dibuka, jadi harga saat ini juga belum bisa saya pastikan.')
        return dict(plan={'kind':'unavailable_business_information'},catalog_ids=[d['id'] for d in named],
                    fingerprint=hashlib.sha256(json.dumps(records,sort_keys=True).encode()).hexdigest(),
                    status='policy_unavailable',docs=docs if mode!='unavailable' else [],
                    sources=[source_payload(d,i,'deterministic_catalog_lookup') for i,d in enumerate(docs,1)] if mode!='unavailable' else [],
                    reply='\n\n'.join(lines))
    if plan is None and not CARE.search(text) and not re.search(r'promo|diskon|kemarin|histori|sebelum|dulu|bulan lalu|minggu lalu',text):
        requested=[]
        if re.search(r'\b(harga|biaya|tarif)\b',text):requested.append('price')
        if re.search(r'\b(durasi|lama|menit)\b',text):requested.append('duration_min')
        residual=text
        for item in named:
            residual=residual.replace(item['fields']['name'].casefold(),' ')
        residual=remove_service_words(residual,named)
        allowed=set('berapa berapakah harga biaya tarif dan serta durasi lama menit reguler layanan treatment perawatan apa yang tercatat sekarang saat ini tolong sebutkan jelaskan perbedaan beda selisih dibanding dibandingkan bandingkan dengan antara itu nya salon di tien untuk'.split())
        simple=all(word in allowed for word in re.findall(r'\w+',residual))
        if requested and (mode=='unavailable' or not records or (named and simple)):
            plan=dict(kind='named',filters=[],order='id',extreme=None,fields=requested)
    if plan is None:
        return None
    fingerprint = hashlib.sha256(json.dumps(records,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    base = dict(plan=plan,catalog_ids=[d['id'] for d in records],fingerprint=fingerprint)
    if plan['kind']=='clarify_filter':
        return dict(base,status='policy_clarification',sources=[],docs=[],
                    reply='Batas harga yang kamu mau berapa? Tulis angkanya, misalnya “maksimal Rp300.000”.')
    if mode=='unavailable':
        return dict(base,status='policy_unavailable',sources=[],docs=[],
                    reply='Daftar layanan sedang tidak bisa dibuka, jadi harga dan durasinya belum bisa saya pastikan. Coba lagi sebentar lagi atau tanyakan langsung ke TIEN SALON.')
    if plan['kind']=='named':
        if not named:
            return dict(base,status='policy_unavailable',sources=[],docs=[],
                        reply='Layanan itu belum ada di daftar TIEN SALON, jadi harga dan durasinya belum bisa saya pastikan. Tanyakan langsung ke salon.')
        docs=[RetrievedDoc(id=d['id'],file=d['file'],section=d['section'],snippet=d['text'],
                           metadata={k:v for k,v in d.items() if k not in {'text','fields'}}) for d in named]
        lines=[]
        if len(named)>1:
            lines.append('Ini rincian tiap layanan:\n')
        for number,d in enumerate(named,1):
            fields=d['fields'];values=[]
            if 'price' in plan['fields']:values.append('harga **'+rupiah(fields['price'])+'**')
            if 'duration_min' in plan['fields']:values.append('durasi **'+str(fields['duration_min'])+' menit**')
            label=everyday_label(d)
            lines.append(f"- **{fields['name']}**"+(f' ({label})' if label else '')+': '+', '.join(values)+f'. [{number}]')
        if len(named)==2 and re.search(r'beda|banding|selisih',text):
            a,b=[d['fields'] for d in named]
            if 'price' in plan['fields']:lines.append('Selisih harga: '+rupiah(abs(a['price']-b['price']))+'.')
            if 'duration_min' in plan['fields']:lines.append('Selisih durasi: '+str(abs(a['duration_min']-b['duration_min']))+' menit.')
        if mode!='live':lines.append('\nData berasal dari snapshot penelitian 20 Oktober 2026; bukan konfirmasi harga terkini.')
        elif 'price' in plan['fields']:lines.append('\nIni sesuai daftar harga TIEN SALON saat ini. Harga akhirnya mengikuti konfirmasi salon saat reservasi.')
        else:lines.append('\nIni sesuai daftar layanan TIEN SALON saat ini.')
        return dict(base,status='catalog_lookup',sources=[source_payload(d,i,'deterministic_catalog_lookup') for i,d in enumerate(docs,1)],
                    docs=docs,reply='\n'.join(lines))
    selected = records
    for op, value in plan['filters']:
        compare = {'lt':lambda p:p<value,'le':lambda p:p<=value,'gt':lambda p:p>value,'ge':lambda p:p>=value}[op]
        selected = [d for d in selected if compare(d['fields']['price'])]
    if plan['extreme'] and selected:
        extreme = (min if plan['extreme']=='min' else max)(d['fields']['price'] for d in selected)
        selected = [d for d in selected if d['fields']['price']==extreme]
    selected = sorted(selected,key=lambda d: ((-1 if plan['order']=='price_desc' else 1)*d['fields']['price'], d['id'])
                      if plan['order']!='id' else (d['fields']['id'],d['id']))
    docs = [RetrievedDoc(id=d['id'],file=d['file'],section=d['section'],snippet=d['text'],
                         metadata={k:v for k,v in d.items() if k not in {'text','fields'}}) for d in records]
    scope = '' if mode=='live' else ' berdasarkan snapshot penelitian; bukan konfirmasi harga terkini'
    # A catalog-level citation records the entire scan, including empty results.
    summary = {'id':('live' if mode=='live' else 'snapshot')+':catalog-query',
               'file':'services.live.json' if mode=='live' else 'services.snapshot.json',
               'title':'Daftar layanan TIEN SALON'+('' if mode=='live' else ' (snapshot penelitian)'),
               'snippet':json.dumps({'operation':plan,'scanned_ids':base['catalog_ids'],
                                     'matched_ids':[d['id'] for d in selected],'matched_count':len(selected)},ensure_ascii=False),
               'usage':'deterministic_catalog_lookup','citation_number':1}
    heading = f'Ada **{len(selected)} layanan** di TIEN SALON' if selected else 'Belum ada layanan di daftar TIEN SALON'
    if plan['filters']:
        labels={'lt':'kurang dari','le':'maksimal','gt':'lebih dari','ge':'minimal'}
        heading += ' dengan harga '+ ' dan '.join(labels[op]+' '+rupiah(value) for op,value in plan['filters'])
    elif plan['extreme']:
        heading += ' dengan harga '+('terendah' if plan['extreme']=='min' else 'tertinggi')
    heading += f'{scope}. [1]'
    sources = [summary]
    if plan['kind']=='count' or not selected:
        return dict(base,status='catalog_lookup',sources=sources,docs=docs,reply=heading)
    # Bound the rendered list explicitly, never describe a truncated list as complete.
    limit=30
    lines=[heading,'']
    if plan['order']!='id':
        lines += ['Urutan harga '+('tertinggi ke terendah.' if plan['order']=='price_desc' else 'terendah ke tertinggi.'),'']
    by_id={d.id:d for d in docs}
    for number, d in enumerate(selected[:limit],start=2):
        fields=d['fields']
        lines.append(f"- **{fields['name']}**: {rupiah(fields['price'])}, {fields['duration_min']} menit. [{number}]")
        sources.append(source_payload(by_id[d['id']],number,'deterministic_catalog_lookup'))
    if len(selected)>limit:
        lines += ['',f'Ditampilkan {limit} dari {len(selected)} layanan yang cocok. Persempit batas harganya supaya daftarnya lebih pendek.']
    return dict(base,status='catalog_lookup',sources=sources,docs=docs,reply='\n'.join(lines))
