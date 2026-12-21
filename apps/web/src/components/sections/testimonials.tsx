'use client';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { ArrowUpRight, Star } from 'lucide-react';
import { StarRating } from '@/components/ui/star-rating';
import { testimonials, reviewsUrl } from '@/data/testimonials';
import './reviews.css';

function Review({ name, content, rating }: (typeof testimonials)[number]): ReactElement {
  return (
    <article>
      <div className="review-author">
        <strong>{name}</strong>
        <StarRating rating={rating} />
      </div>
      <blockquote>“{content}”</blockquote>
    </article>
  );
}

function ReviewForm(): ReactElement {
  const [name, setName] = useState('');
  const [rating, setRating] = useState(0);
  const [content, setContent] = useState('');
  const [preview, setPreview] = useState(false);
  const [message, setMessage] = useState('');
  async function copyText() {
    try {
      await navigator.clipboard.writeText(content.trim());
      setMessage(
        'Teks disalin. Pilih Tulis ulasan di Google Maps, beri bintang, lalu tempel teksnya.',
      );
    } catch {
      setMessage('Pilih dan salin teks di atas, lalu tempel di Google Maps.');
    }
  }
  return (
    <div className="review-editor">
      <div className="review-intro">
        <h3>{preview ? 'Pratinjau ulasan' : 'Tulis ulasan'}</h3>
        <p>
          {preview
            ? 'Google Maps akan menampilkan nama akun Google kamu.'
            : 'Bagaimana pengalamanmu di TIEN Salon?'}
        </p>
      </div>
      {preview ? (
        <div className="review-fields">
          <Review name={name.trim()} rating={rating} content={content.trim()} />
          <div className="review-controls">
            <button
              type="button"
              onClick={() => {
                setPreview(false);
                setMessage('');
              }}
            >
              Edit
            </button>
            <button className="review-primary" type="button" onClick={copyText}>
              Salin teks
            </button>
          </div>
          <p role="status">
            {message || 'Salin teks ulasan, lalu buka Google Maps untuk menerbitkannya.'}
          </p>
          <a href={reviewsUrl} target="_blank" rel="noopener noreferrer">
            Buka Google Maps <ArrowUpRight size={16} />
          </a>
        </div>
      ) : (
        <form
          className="review-fields"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim() || !content.trim()) {
              setMessage('Isi nama dan ulasan terlebih dahulu.');
              return;
            }
            setMessage('');
            setPreview(true);
          }}
        >
          <label>
            Nama
            <input
              required
              autoComplete="given-name"
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nama panggilan"
            />
          </label>
          <fieldset>
            <legend>Penilaian</legend>
            <div className="review-pick">
              {[1, 2, 3, 4, 5].map((n) => (
                <label key={n}>
                  <input
                    aria-label={n + ' bintang'}
                    type="radio"
                    name="stars"
                    value={n}
                    required
                    checked={rating === n}
                    onChange={() => setRating(n)}
                  />
                  <Star size={25} aria-hidden fill={rating >= n ? 'currentColor' : 'none'} />
                </label>
              ))}
              <output>{rating ? rating + ' dari 5' : ''}</output>
            </div>
          </fieldset>
          <label>
            Ulasan
            <textarea
              required
              maxLength={500}
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Ceritakan layanan yang kamu coba dan hasilnya."
            />
          </label>
          {message && <p role="alert">{message}</p>}
          <div className="review-controls">
            <p>Ulasan baru terbit setelah kamu mengirimnya di Google Maps.</p>
            <button className="review-primary" type="submit">
              Pratinjau
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function Testimonials(): ReactElement {
  return (
    <section className="site-section salon-reviews" aria-labelledby="reviews-heading">
      <div className="site-container review-columns">
        <div>
          <h2 id="reviews-heading">
            Cerita <em>pelanggan</em>
          </h2>
          {testimonials
            .filter((item) => item.rating === 5)
            .slice(0, 3)
            .map((item) => (
              <Review key={item.name} {...item} />
            ))}
          <a className="review-all" href={reviewsUrl} target="_blank" rel="noopener noreferrer">
            Lihat semua ulasan di Google Maps <ArrowUpRight size={17} />
          </a>
        </div>
        <ReviewForm />
      </div>
    </section>
  );
}
