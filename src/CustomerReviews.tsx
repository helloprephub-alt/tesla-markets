import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Star, MessageSquareText, Send, ShieldCheck } from 'lucide-react';
import { supabase } from './lib/supabase';
import './CustomerReviews.css';

type ReviewRow = {
  id: string; product_id: string; customer_name: string; customer_avatar_url?: string | null; rating: number;
  review_text: string; review_date: string; verified_purchase: boolean;
};
export function CustomerReviews({ productId, productName }: { productId: string; productName: string }) {
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [total, setTotal] = useState(0);
  const [average, setAverage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState('');
  const [rating, setRating] = useState(5);
  const [review, setReview] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const [listResult, summaryResult] = await Promise.all([
        supabase.from('customer_reviews').select('id,product_id,customer_name,customer_avatar_url,rating,review_text,review_date,verified_purchase')
          .eq('product_id', productId).eq('status', 'published')
          .order('review_date', { ascending: false }).limit(6),
        supabase.from('product_review_summaries').select('review_count,rating_value')
          .eq('product_id', productId).maybeSingle()
      ]);
      if (!active) return;
      if (listResult.error || summaryResult.error) {
        console.warn('[CustomerReviews] Review data unavailable:', listResult.error?.message || summaryResult.error?.message);
      }
      const summary = summaryResult.data;
      setRows((listResult.data || []) as ReviewRow[]);
      setTotal(Number(summary?.review_count || 0));
      setAverage(Number(summary?.rating_value || 0));
      setLoading(false);
    })();
    return () => { active = false; };
  }, [productId]);

  const stars = useMemo(() => (value: number) => Array.from({ length: 5 }, (_, i) => <Star key={i} size={15} fill={i < value ? 'currentColor' : 'none'} />), []);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setMessage('');
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) throw new Error('Please sign in before submitting a review.');
      const displayName = name.trim() || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Customer';
      const { error } = await supabase.from('customer_reviews').insert({
        product_id: productId, product_name: productName, customer_id: user.id,
        customer_name: displayName, order_reference: orderReference.trim() || null, rating, review_text: review.trim(),
        status: 'pending', verified_purchase: false, source: 'website'
      });
      if (error) throw error;
      setReview(''); setOrderReference(''); setExpanded(false);
      setMessage('Thank you. Your review has been submitted for moderation and will appear after approval.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'We could not submit your review. Please try again.');
    } finally { setBusy(false); }
  };

  return <section className="tm-reviews" aria-labelledby="tm-reviews-title">
    <div className="tm-reviews-heading">
      <div><span className="tm-reviews-kicker">CUSTOMER FEEDBACK</span><h3 id="tm-reviews-title">Customer reviews</h3><p>Feedback for {productName}</p></div>
      <div className="tm-reviews-summary"><strong>{total ? average.toFixed(1) : '—'}</strong><span className="tm-reviews-stars">{stars(Math.round(average))}</span><small>{total.toLocaleString()} published reviews</small></div>
    </div>
    {message && <p className="tm-reviews-message" role="status">{message}</p>}
    {loading ? <p className="tm-reviews-empty">Loading customer feedback…</p>
      : rows.length ? <div className="tm-reviews-grid">{rows.map(item => <article className="tm-review-card" key={item.id}>
        <div className="tm-review-card-top">{item.customer_avatar_url?<img className="tm-product-review-avatar" src={item.customer_avatar_url} alt="" loading="lazy"/>:<span className="tm-product-review-avatar tm-product-review-initials">{item.customer_name.trim().split(/\\s+/).slice(0,2).map(part=>part[0]?.toUpperCase()).join('')}</span>}<b>{item.customer_name}</b><time dateTime={item.review_date}>{new Date(item.review_date + 'T00:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})}</time></div>
        <div className="tm-review-stars" aria-label={item.rating + ' out of 5 stars'}>{stars(item.rating)}</div>
        <p>{item.review_text}</p>
        {item.verified_purchase && <span className="tm-review-verified"><ShieldCheck size={13}/> Verified purchase</span>}
      </article>)}</div>
      : <div className="tm-reviews-empty"><MessageSquareText size={22}/><p>No published reviews for this product yet. Be the first to share feedback.</p></div>}
    {total > rows.length && <small className="tm-reviews-count">Showing the latest {rows.length} of {total.toLocaleString()} published reviews.</small>}
    <button type="button" className="tm-reviews-write" onClick={() => setExpanded(value => !value)}><Send size={15}/>{expanded ? 'Close review form' : 'Write a review'}</button>
    {expanded && <form className="tm-reviews-form" onSubmit={submit}>
      <label>Your display name<input value={name} onChange={event => setName(event.target.value)} maxLength={120} placeholder="Name shown with your review"/></label>
      <label>Order reference (optional)<input value={orderReference} onChange={event => setOrderReference(event.target.value)} maxLength={100} placeholder="Enter the order reference if available"/></label>
      <label>Rating<select value={rating} onChange={event => setRating(Number(event.target.value))}><option value={5}>5 stars</option><option value={4}>4 stars</option><option value={3}>3 stars</option><option value={2}>2 stars</option><option value={1}>1 star</option></select></label>
      <label>Your review<textarea value={review} onChange={event => setReview(event.target.value)} minLength={10} maxLength={3000} required placeholder={'Share your experience with ' + productName}/></label>
      <small>Reviews are moderated before publication. Purchase verification is only shown after an order is matched.</small>
      <button type="submit" disabled={busy || review.trim().length < 10}>{busy ? 'Submitting…' : 'Submit review'}</button>
    </form>}
  </section>;
}
