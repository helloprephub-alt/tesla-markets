import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronDown, MessageSquareText, Search, ShieldCheck, Star, X } from 'lucide-react';
import { supabase } from './lib/supabase';
import { storeProducts } from './marketplace-catalog';
import { productAssetUrl } from './product-assets.generated';
import { models } from './vehicle-catalog';
import './ReviewsExperience.css';

type ReviewRecord = {
  id: string;
  product_id: string;
  product_name: string;
  customer_name: string;
  customer_avatar_url?: string | null;
  rating: number;
  review_text: string;
  review_date: string;
  verified_purchase: boolean;
};

type ReviewSummary = { review_count: number; rating_value: number };

const PAGE_SIZE = 12;
const REVIEW_FIELDS = 'id,product_id,product_name,customer_name,customer_avatar_url,rating,review_text,review_date,verified_purchase';

function initials(name: string) {
  return name.trim().split(/\\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('') || 'TM';
}

function productImage(review: ReviewRecord) {
  const product = storeProducts.find(item => item.id === review.product_id)
    || storeProducts.find(item => item.name.toLowerCase() === review.product_name.toLowerCase());
  const vehicle = models.find(item => item.id === review.product_id)
    || models.find(item => item.name.toLowerCase() === review.product_name.toLowerCase());
  const source = product?.image || product?.gallery?.[0] || vehicle?.gallery?.[0];
  return source ? productAssetUrl(source) : '';
}

function Stars({ value, size = 15 }: { value: number; size?: number }) {
  return <span className="tm-reviews-stars" aria-label={value + ' out of 5 stars'}>
    {Array.from({ length: 5 }, (_, index) => <Star key={index} size={size} fill={index < value ? 'currentColor' : 'none'} strokeWidth={1.8} />)}
  </span>;
}

function ReviewAvatar({ review }: { review: ReviewRecord }) {
  return review.customer_avatar_url
    ? <img className="tm-review-avatar" src={review.customer_avatar_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
    : <span className="tm-review-avatar tm-review-avatar-initials" aria-hidden="true">{initials(review.customer_name)}</span>;
}

function ReviewCard({ review, compact = false }: { review: ReviewRecord; compact?: boolean }) {
  const image = productImage(review);
  return <article className={'tm-review-card' + (compact ? ' tm-review-card-compact' : '')}>
    <div className="tm-review-card-heading">
      <ReviewAvatar review={review} />
      <div className="tm-review-person">
        <strong>{review.customer_name}</strong>
        {review.verified_purchase && <span className="tm-review-verified"><ShieldCheck size={13} /> Verified buyer</span>}
      </div>
      <time dateTime={review.review_date}>{new Date(review.review_date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</time>
    </div>
    <Stars value={review.rating} />
    <p className="tm-review-copy">{review.review_text}</p>
    <div className="tm-review-product">
      {image ? <img src={image} alt={review.product_name} loading="lazy" decoding="async" /> : <span className="tm-review-product-fallback"><MessageSquareText size={18}/></span>}
      <span><strong>{review.product_name}</strong><small>Purchased product</small></span>
    </div>
  </article>;
}

async function fetchReviewSummary() {
  const { data, error } = await supabase.from('product_review_summaries').select('review_count,rating_value');
  if (error) throw error;
  return (data || []).reduce((summary: ReviewSummary, item: any) => {
    const count = Number(item.review_count || 0);
    return {
      review_count: summary.review_count + count,
      rating_value: summary.rating_value + Number(item.rating_value || 0) * count
    };
  }, { review_count: 0, rating_value: 0 });
}

export function HomeReviewsPreview({ onViewAll }: { onViewAll: () => void }) {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ review_count: 0, rating_value: 0 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [listResult, summaryResult] = await Promise.all([
        supabase.from('customer_reviews').select(REVIEW_FIELDS).eq('status', 'published').order('review_date', { ascending: false }).order('created_at', { ascending: false }).limit(5),
        fetchReviewSummary().catch(error => {
          console.warn('[HomeReviewsPreview] Summary unavailable:', error instanceof Error ? error.message : error);
          return { review_count: 0, rating_value: 0 };
        })
      ]);
      if (!active) return;
      if (listResult.error) {
        console.warn('[HomeReviewsPreview] Reviews unavailable:', listResult.error.message);
        setReady(true);
        return;
      }
      setReviews((listResult.data || []) as ReviewRecord[]);
      setSummary(summaryResult);
      setReady(true);
    })();
    return () => { active = false; };
  }, []);

  if (!ready || reviews.length === 0) return null;
  const average = summary.review_count ? (summary.rating_value / summary.review_count).toFixed(1) : '—';

  return <section className="tm-home-reviews" aria-labelledby="tm-home-reviews-title">
    <div className="tm-home-reviews-head">
      <div>
        <span className="tm-reviews-eyebrow">FROM OUR CUSTOMERS</span>
        <h2 id="tm-home-reviews-title">Customer reviews</h2>
        <p>Experiences shared by customers across the Tesla Markets shop.</p>
      </div>
      <div className="tm-home-reviews-score">
        <strong>{average}</strong><Stars value={Math.round(Number(average) || 0)} size={17}/>
        <small>{summary.review_count.toLocaleString()} published reviews</small>
      </div>
    </div>
    <div className="tm-home-reviews-grid">{reviews.map(review => <ReviewCard key={review.id} review={review} compact />)}</div>
    <div className="tm-home-reviews-footer">
      <span>Customer feedback, shared in their own words.</span>
      <button type="button" onClick={onViewAll}>View all reviews <ArrowRight size={16}/></button>
    </div>
  </section>;
}

export function ReviewsPage({ onLogin }: { onLogin: () => void }) {
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>({ review_count: 0, rating_value: 0 });
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [ratingFilter, setRatingFilter] = useState('all');
  const [productFilter, setProductFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('all');
  const [sort, setSort] = useState('newest');
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [writeOpen, setWriteOpen] = useState(false);
  const [submitBusy, setSubmitBusy] = useState(false);
  const [submitMessage, setSubmitMessage] = useState('');
  const [productId, setProductId] = useState(storeProducts[0]?.id || '');
  const [customerName, setCustomerName] = useState('');
  const [orderReference, setOrderReference] = useState('');
  const [rating, setRating] = useState(5);
  const [reviewText, setReviewText] = useState('');

  const products = useMemo(() => {
    const options = [...storeProducts.map(item => ({id:item.id,name:item.name})), ...models.map(item => ({id:item.id,name:item.name}))];
    return [...new Map(options.map(item => [item.id,item])).values()].sort((a,b)=>a.name.localeCompare(b.name));
  }, []);
  const months = useMemo(() => Array.from({ length: 18 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - index);
    const value = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
    return { value, label: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  }), []);
  const average = summary.review_count ? (summary.rating_value / summary.review_count).toFixed(1) : '—';

  const loadPage = async (pageIndex: number, append: boolean) => {
    if (append) setLoadingMore(true); else setLoading(true);
    setError('');
    try {
      let query = supabase.from('customer_reviews').select(REVIEW_FIELDS, { count: 'exact' }).eq('status', 'published');
      if (ratingFilter !== 'all') query = query.eq('rating', Number(ratingFilter));
      if (productFilter !== 'all') query = query.eq('product_id', productFilter);
      if (monthFilter !== 'all') {
        const [year, month] = monthFilter.split('-').map(Number);
        const start = new Date(Date.UTC(year, month - 1, 1)).toISOString().slice(0, 10);
        const end = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
        query = query.gte('review_date', start).lt('review_date', end);
      }
      if (search.trim()) {
        const safeTerm = search.trim().replace(/[,%()]/g, ' ').replace(/\\s+/g, ' ').slice(0, 80);
        if (safeTerm) query = query.or('review_text.ilike.%' + safeTerm + '%,product_name.ilike.%' + safeTerm + '%,customer_name.ilike.%' + safeTerm + '%');
      }
      if (sort === 'oldest') query = query.order('review_date', { ascending: true });
      else if (sort === 'highest') query = query.order('rating', { ascending: false }).order('review_date', { ascending: false });
      else if (sort === 'lowest') query = query.order('rating', { ascending: true }).order('review_date', { ascending: false });
      else query = query.order('review_date', { ascending: false });
      query = query.order('created_at', { ascending: false }).range(pageIndex * PAGE_SIZE, pageIndex * PAGE_SIZE + PAGE_SIZE - 1);
      const [listResult, summaryResult] = await Promise.all([query, fetchReviewSummary()]);
      if (listResult.error) throw listResult.error;
      setReviews(current => append ? [...current, ...((listResult.data || []) as ReviewRecord[])] : (listResult.data || []) as ReviewRecord[]);
      setTotal(listResult.count || 0);
      setSummary(summaryResult);
      setPage(pageIndex);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Customer reviews could not be loaded.');
      if (!append) { setReviews([]); setTotal(0); }
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => { void loadPage(0, false); }, [ratingFilter, productFilter, monthFilter, sort, search]);

  const groupedReviews = useMemo(() => {
    const groups = new Map<string, ReviewRecord[]>();
    for (const review of reviews) {
      const date = new Date(review.review_date + 'T00:00:00');
      const label = date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
      groups.set(label, [...(groups.get(label) || []), review]);
    }
    return [...groups.entries()];
  }, [reviews]);

  const submitReview = async (event: FormEvent) => {
    event.preventDefault();
    if (submitBusy) return;
    setSubmitBusy(true);
    setSubmitMessage('');
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!user) { onLogin(); return; }
      const product = products.find(item => item.id === productId);
      if (!product) throw new Error('Choose a product before submitting your review.');
      const displayName = customerName.trim() || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Customer';
      const { error: insertError } = await supabase.from('customer_reviews').insert({
        product_id: product.id,
        product_name: product.name,
        customer_id: user.id,
        customer_name: displayName,
        order_reference: orderReference.trim() || null,
        rating,
        review_text: reviewText.trim(),
        status: 'pending',
        verified_purchase: false,
        source: 'website'
      });
      if (insertError) throw insertError;
      setReviewText('');
      setOrderReference('');
      setWriteOpen(false);
      setSubmitMessage('Thank you. Your review has been received and will appear after moderation.');
    } catch (submitError) {
      setSubmitMessage(submitError instanceof Error ? submitError.message : 'Your review could not be submitted. Please try again.');
    } finally {
      setSubmitBusy(false);
    }
  };

  return <main className="tm-reviews-page">
    <section className="tm-reviews-page-hero">
      <div className="tm-reviews-page-heading">
        <span className="tm-reviews-eyebrow">TESLA MARKETS / CUSTOMER FEEDBACK</span>
        <h1>Customer reviews</h1>
        <p>Read experiences shared by customers across our product collection.</p>
      </div>
      <div className="tm-reviews-page-score">
        <div><strong>{average}</strong><Stars value={Math.round(Number(average) || 0)} size={21}/></div>
        <span>{summary.review_count.toLocaleString()} published reviews</span>
      </div>
      <button className="tm-reviews-write-button" type="button" onClick={async () => {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) { onLogin(); return; }
        setWriteOpen(value => !value);
      }}><MessageSquareText size={17}/>{writeOpen ? 'Close form' : 'Write a review'}</button>
    </section>

    {writeOpen && <form className="tm-reviews-submit-panel" onSubmit={submitReview}>
      <div className="tm-reviews-submit-head"><div><span className="tm-reviews-eyebrow">SHARE YOUR EXPERIENCE</span><h2>Write a review</h2></div><button type="button" onClick={() => setWriteOpen(false)} aria-label="Close review form"><X size={18}/></button></div>
      <label>Product<select value={productId} onChange={event => setProductId(event.target.value)} required>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
      <label>Your display name<input value={customerName} onChange={event => setCustomerName(event.target.value)} maxLength={120} placeholder="Name shown with your review"/></label>
      <label>Order reference (optional)<input value={orderReference} onChange={event => setOrderReference(event.target.value)} maxLength={100} placeholder="Your order reference"/></label>
      <label>Rating<select value={rating} onChange={event => setRating(Number(event.target.value))}><option value={5}>5 stars</option><option value={4}>4 stars</option><option value={3}>3 stars</option><option value={2}>2 stars</option><option value={1}>1 star</option></select></label>
      <label className="tm-reviews-submit-wide">Your review<textarea value={reviewText} onChange={event => setReviewText(event.target.value)} minLength={10} maxLength={3000} required placeholder="Tell other customers about your experience with this product."/></label>
      <div className="tm-reviews-submit-actions"><small>Reviews are moderated before publication. A verified-buyer label is only added after an actual order match.</small><button type="submit" disabled={submitBusy || reviewText.trim().length < 10}>{submitBusy ? 'Submitting…' : 'Submit review'}</button></div>
    </form>}
    {submitMessage && <p className="tm-reviews-submit-message" role="status">{submitMessage}</p>}

    <section className="tm-reviews-browse">
      <div className="tm-reviews-browse-head"><div><span className="tm-reviews-eyebrow">THE CUSTOMER VOICE</span><h2>Browse customer experiences</h2><p>{total.toLocaleString()} published reviews</p></div><span className="tm-reviews-results-count">{reviews.length ? 'Showing ' + reviews.length + ' of ' + total : 'No reviews found'}</span></div>
      <form className="tm-reviews-filterbar" onSubmit={event => { event.preventDefault(); setSearch(searchDraft.trim()); }}>
        <label className="tm-reviews-search"><Search size={17}/><input value={searchDraft} onChange={event => setSearchDraft(event.target.value)} placeholder="Search reviews or products"/></label>
        <label><span>Rating</span><select value={ratingFilter} onChange={event => setRatingFilter(event.target.value)}><option value="all">All ratings</option>{[5,4,3,2,1].map(value => <option key={value} value={value}>{value} stars</option>)}</select></label>
        <label><span>Product</span><select value={productFilter} onChange={event => setProductFilter(event.target.value)}><option value="all">All products</option>{products.map(product => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
        <label><span>Month</span><select value={monthFilter} onChange={event => setMonthFilter(event.target.value)}><option value="all">All dates</option>{months.map(month => <option key={month.value} value={month.value}>{month.label}</option>)}</select></label>
        <label><span>Sort by</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="newest">Most recent</option><option value="oldest">Oldest</option><option value="highest">Highest rated</option><option value="lowest">Lowest rated</option></select></label>
      </form>
      {error && <div className="tm-reviews-error" role="alert">{error}<button type="button" onClick={() => void loadPage(0, false)}>Try again</button></div>}
      {loading ? <div className="tm-reviews-loading">Loading customer reviews…</div>
        : reviews.length ? <div className="tm-reviews-groups">{groupedReviews.map(([month, items]) => <section className="tm-reviews-month" key={month}><h3><CalendarDays size={17}/>{month}</h3><div className="tm-reviews-list">{items.map(review => <ReviewCard key={review.id} review={review}/>)}</div></section>)}</div>
        : <div className="tm-reviews-empty-state"><MessageSquareText size={30}/><h3>No published reviews yet</h3><p>Customer feedback will appear here after it has been submitted, reviewed and approved.</p><button type="button" onClick={async () => { const { data: { user } } = await supabase.auth.getUser(); if (!user) onLogin(); else setWriteOpen(true); }}>Be the first to write a review</button></div>}
      {!loading && reviews.length > 0 && reviews.length < total && <div className="tm-reviews-load-more"><button type="button" disabled={loadingMore} onClick={() => void loadPage(page + 1, true)}>{loadingMore ? 'Loading…' : 'Load more reviews'}<ChevronDown size={17}/></button><small>Showing {reviews.length} of {total} reviews</small></div>}
    </section>
  </main>;
}
