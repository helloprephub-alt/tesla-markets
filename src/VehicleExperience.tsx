import { publicText, type PublicLanguage } from './public-i18n';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, Copy, Maximize2, Palette, SlidersHorizontal, X } from 'lucide-react';

type Variant = { name: string; price: string; discountPercent?: number; inviteOnly?: boolean };
const discountedVehiclePrice = (price: string, discountPercent = 0) => {
  const amount = Number(price.replace(/[^0-9.]/g,''));
  return Number.isFinite(amount) && amount > 0 ? Math.round(amount * (1 - discountPercent / 100)) : null;
};
const vehicleMoney = (amount: number) => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:0}).format(amount);
type Model = {
  id: string; name: string; subtitle: string; variants: Variant[]; lease?: string;
  priceNote: string; gallery: string[]; range: string; performance: string;
  drivetrain: string; features: string[]; colors: string[]; wheels: string[];
};

const models: Model[] = [
  { id: 'model-3', name: 'Model 3', subtitle: 'Electric sedan', variants: [
    { name: 'Model 3 Rear-Wheel Drive', price: '$36,990', discountPercent: 35 }, { name: 'Model 3 Premium', price: '$42,490', discountPercent: 40 }, { name: 'Model 3 Performance', price: '$54,990', discountPercent: 45 }
  ], lease: 'Lease and finance options vary by market', priceNote: 'Starting prices supplied by Tesla Markets management; final quotation and availability are confirmed individually.',
    gallery: Array.from({ length: 5 }, (_, i) => '/resources/model-3-' + (i + 1) + '.jpg'), range: 'Up to 321 miles (EPA estimate; configuration-dependent)', performance: '0–60 mph in as little as 5.8 seconds, depending on trim', drivetrain: 'Rear-wheel or all-wheel drive, depending on trim',
    features: ['Five-seat electric sedan', 'Glass roof and minimalist cabin', 'Driver assistance options', 'Configuration and delivery subject to confirmation'],
    colors: ['Pearl White', 'Solid Black', 'Stealth Grey', 'Quicksilver', 'Ultra Red', 'Deep Blue'], wheels: ['18-inch Photon', '19-inch Nova'] },
  { id: 'model-y', name: 'Model Y', subtitle: 'Electric SUV', variants: [
    { name: 'Model Y Rear-Wheel Drive', price: '$39,990', discountPercent: 35 }, { name: 'Model Y Premium Rear-Wheel Drive', price: '$45,990', discountPercent: 38 }, { name: 'Model Y Premium All-Wheel Drive', price: '$49,990', discountPercent: 40 }, { name: 'Model YL Premium All-Wheel Drive', price: '$61,990', discountPercent: 42 }, { name: 'Model Y Performance All-Wheel Drive', price: '$57,990', discountPercent: 45 }
  ], lease: 'Lease and finance options vary by market', priceNote: 'Starting prices supplied by Tesla Markets management; final quotation and availability are confirmed individually.',
    gallery: Array.from({ length: 5 }, (_, i) => '/resources/model-y-' + (i + 1) + '.jpg'), range: 'Up to 321 miles (EPA estimate; configuration-dependent)', performance: '0–60 mph in as little as 6.8 seconds, depending on trim', drivetrain: 'Rear-wheel or all-wheel drive, depending on trim',
    features: ['Versatile electric SUV layout', 'Flexible passenger and cargo space', 'Driver assistance options', 'Configuration and delivery subject to confirmation'],
    colors: ['Pearl White', 'Solid Black', 'Stealth Grey', 'Quicksilver', 'Ultra Red', 'Deep Blue'], wheels: ['19-inch Gemini', '20-inch Induction'] },
  { id: 'cybertruck', name: 'Cybertruck', subtitle: 'All-electric utility vehicle', variants: [
    { name: 'Cybertruck Dual Motor All-Wheel Drive', price: '$74,990', discountPercent: 35 }, { name: 'Cybertruck Premium All-Wheel Drive', price: '$84,990', discountPercent: 40 }, { name: 'Cyberbeast', price: '$99,990', discountPercent: 45 }
  ], lease: 'Lease and finance options vary by market', priceNote: 'Starting prices supplied by Tesla Markets management; trim, market availability and final quotation require confirmation.',
    gallery: [1, 2, 3, 4, 5, 6, 7, 9].map((number) => '/resources/cybertruck-' + number + '.jpg'), range: 'Up to 325 miles (EPA estimate; configuration-dependent)', performance: '0–60 mph in as little as 4.1 seconds on the listed configuration', drivetrain: 'Dual-motor or tri-motor all-wheel drive, depending on trim',
    features: ['Stainless-steel exoskeleton design', 'Utility-focused storage and load area', 'Adaptive air suspension on selected versions', 'Final specification must be confirmed'],
    colors: ['Stainless Steel', 'Matte Black preference', 'Arctic White preference'], wheels: ['20-inch Core', 'Cyber Wheel'] },
  { id: 'roadster', name: 'Roadster', subtitle: 'Next-generation electric sports car', variants: [
    { name: 'Roadster Performance', price: '$45,000', discountPercent: 35 }, { name: 'Roadster Thrust', price: '$245,000', discountPercent: 40 }, { name: 'Roadster Limited', price: 'Price to be specified' }, { name: 'Roadster Rocket', price: 'Invite only', inviteOnly: true }
  ], priceNote: 'Roadster variant labels and prices supplied by Tesla Markets management. Confirm specification and availability with management.',
    gallery: Array.from({ length: 5 }, (_, i) => '/resources/roadster-' + (i + 2) + '.jpg'), range: 'Up to 620 miles (Tesla estimate)', performance: 'Tesla lists 0–60 mph in 1.9 seconds and a top speed above 250 mph; final production specification may change', drivetrain: 'Final production specification to be confirmed',
    features: ['Next-generation electric sports car', 'Roadster information and reservation enquiries', 'Specifications and delivery timing require confirmation'],
    colors: ['Pearl White preference', 'Solid Black preference', 'Ultra Red preference', 'Deep Blue preference'], wheels: ['Performance wheel preference', 'Aero wheel preference'] },
  { id: 'semi', name: 'Tesla Semi', subtitle: 'All-electric heavy-duty truck', variants: [{ name: 'Tesla Semi', price: '$260,000', discountPercent: 35 }],
    priceNote: 'Catalogue price supplied by Tesla Markets management; final quotation and availability must be confirmed.',
    gallery: Array.from({ length: 10 }, (_, i) => '/resources/semi-' + (i + 1) + '.jpg'), range: 'Up to 500 miles (Tesla estimate)', performance: 'Tesla lists 1.7 kWh per mile energy consumption and up to 1.2 MW charging capability', drivetrain: 'Electric powertrain',
    features: ['Commercial heavy-duty vehicle', 'Designed for freight and fleet operations', 'Fleet suitability and delivery require confirmation', 'Contact management for a formal quotation'],
    colors: ['Factory finish preference', 'Custom fleet finish enquiry'], wheels: ['Standard configuration enquiry'] },
];

export function VehicleExperience({ modelId, onBack, onEnquire, onSelectModel, language = 'en' }: { modelId?: string; onBack: () => void; onEnquire: (context: string) => void; onSelectModel: (id: string) => void; language?: PublicLanguage; }) {
  const tr = (value: string) => publicText(value, language);
  const [color, setColor] = useState('Pearl White');
  const [wheel, setWheel] = useState('');
  const [payment, setPayment] = useState('Cash purchase enquiry');
  const [slide, setSlide] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [variantName, setVariantName] = useState('');
  const [shareCopied, setShareCopied] = useState(false);
  const selected = models.find(model => model.id === modelId);
  const gallery = useMemo(() => selected?.gallery ?? [], [selected]);
  const activeSlide = gallery.length ? ((slide % gallery.length) + gallery.length) % gallery.length : 0;
  const variant = selected?.variants.find(item => item.name === variantName) || selected?.variants[0];
  const copyVehicleLink = async () => {
    if (!selected) return;
    const shareUrl = 'https://teslamarketsofficial.com/vehicle/' + encodeURIComponent(selected.id);
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand('copy');
      textarea.remove();
      if (!copied) return;
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2200);
  };

  const enquire = () => onEnquire([
    selected?.name || 'Vehicle enquiry', 'Selected version: ' + (variant?.name || 'Standard'),
    'Original catalogue price: ' + (variant?.price || 'Request a quote'), 'Promotional discount: ' + (variant?.discountPercent ? variant.discountPercent+'%' : 'No published discount'), 'Discount amount: ' + (variant?.discountPercent && variant?.price ? vehicleMoney(Number(variant.price.replace(/[^0-9.]/g,'')) - (discountedVehiclePrice(variant.price,variant.discountPercent) || 0)) : 'Not applicable'), 'Discounted offer price: ' + (variant?.discountPercent && variant?.price ? vehicleMoney(discountedVehiclePrice(variant.price,variant.discountPercent) || 0) : (variant?.price || 'Request a quote')), 'Displayed offer is subject to final written quotation and availability confirmation.', 'Lease: ' + (selected?.lease || 'Not listed'),
    'Colour preference: ' + color, 'Wheel preference: ' + (wheel || 'To be confirmed'), 'Payment preference: ' + payment,
  ].join(' · '));

  useEffect(() => {
    const title = selected ? selected.name + ' | Tesla Markets Vehicles' : 'Tesla Markets | Vehicles';
    const descriptionText = selected
      ? selected.name + ' — ' + selected.subtitle + '. Explore vehicle photographs, versions, specifications and enquiry details at Tesla Markets.'
      : 'Explore Tesla vehicle collections, compare models and send a vehicle enquiry to Tesla Markets.';
    const canonicalUrl = selected
      ? window.location.origin + window.location.pathname
      : window.location.origin + '/';
    const imageUrl = selected?.gallery?.[0]
      ? new URL(selected.gallery[0], window.location.origin).href
      : 'https://teslamarketsofficial.com/resources/tesla-hero.jpg';
    document.title = title;
    const setMeta = (selector: string, attribute: string, value: string, create: () => HTMLMetaElement) => {
      let element = document.head.querySelector<HTMLMetaElement>(selector);
      if (!element) {
        element = create();
        document.head.appendChild(element);
      }
      element.setAttribute(attribute, value);
    };
    setMeta('meta[name="description"]', 'content', descriptionText, () => {
      const element = document.createElement('meta'); element.name = 'description'; return element;
    });
    setMeta('meta[property="og:title"]', 'content', title, () => {
      const element = document.createElement('meta'); element.setAttribute('property', 'og:title'); return element;
    });
    setMeta('meta[property="og:description"]', 'content', descriptionText, () => {
      const element = document.createElement('meta'); element.setAttribute('property', 'og:description'); return element;
    });
    setMeta('meta[property="og:url"]', 'content', canonicalUrl, () => {
      const element = document.createElement('meta'); element.setAttribute('property', 'og:url'); return element;
    });
    setMeta('meta[property="og:image"]', 'content', imageUrl, () => {
      const element = document.createElement('meta'); element.setAttribute('property', 'og:image'); return element;
    });
    setMeta('meta[name="twitter:title"]', 'content', title, () => {
      const element = document.createElement('meta'); element.name = 'twitter:title'; return element;
    });
    setMeta('meta[name="twitter:description"]', 'content', descriptionText, () => {
      const element = document.createElement('meta'); element.name = 'twitter:description'; return element;
    });
    setMeta('meta[name="twitter:image"]', 'content', imageUrl, () => {
      const element = document.createElement('meta'); element.name = 'twitter:image'; return element;
    });
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;
  }, [selected]);

  useEffect(() => {
    if (!viewerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setViewerOpen(false);
      if (event.key === 'ArrowRight') setSlide(current => (current + 1) % gallery.length);
      if (event.key === 'ArrowLeft') setSlide(current => (current - 1 + gallery.length) % gallery.length);
    };
    document.addEventListener('keydown', onKeyDown);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKeyDown); document.body.style.overflow = ''; };
  }, [viewerOpen, gallery.length]);

  const changeSlide = (direction: number) => setSlide(current => (current + direction + gallery.length) % gallery.length);

  if (!selected) {
    return <main className="vehicle-store">
      <section className="store-hero"><button type="button" className="vehicle-collection-back" onClick={onBack}><ArrowLeft size={16}/><span>Back to home</span></button><div className="eyebrow dark">TESLA MARKETS / VEHICLE COLLECTION</div><h1>{tr('Find your')}<br /><em>{tr('next electric drive.')}</em></h1><p>{tr('Explore each collection, compare versions and send a vehicle enquiry to management.')}</p><div className="store-count">{models.length} {tr('vehicle collections · USD catalogue display')}</div><div className="store-hero-note"><span>VEHICLES ARE A SEPARATE EXPERIENCE</span><small>Compare complete vehicle models and configurations here. Shop products and accessories in the Shop section.</small></div></section>
      <section className="store-grid">{models.map(model => <article className="store-card" key={model.id}>
        <button className="store-card-image" onClick={() => onSelectModel(model.id)} aria-label={tr('View ') + model.name + tr(' gallery')}><img src={model.gallery[0]} alt={model.name + ' vehicle'} loading="lazy" /><span>{model.gallery.length} {tr('PHOTOS · TESLA MARKETS COLLECTION')}</span></button>
        <div className="store-card-copy"><div className="eyebrow dark">{tr(model.subtitle)}</div><h2>{model.name}</h2><strong>{model.variants[0].price === 'Invite only' ? tr('Invite only') : discountedVehiclePrice(model.variants[0].price,model.variants[0].discountPercent)!==null ? <><del className="vehicle-card-original">{model.variants[0].price}</del> {tr('From ')+vehicleMoney(discountedVehiclePrice(model.variants[0].price,model.variants[0].discountPercent)!)} <span className="vehicle-card-discount">{model.variants[0].discountPercent}% OFF</span></> : tr('From ')+model.variants[0].price}</strong>{model.lease && <small>{tr(model.lease)}</small>}<small>{tr(model.priceNote)}</small><button className="btn btn-dark" onClick={() => onSelectModel(model.id)}>{tr('View gallery & details')} <ArrowUpRight size={16} /></button></div>
      </article>)}</section>
      <p className="store-disclaimer">{tr('Prices are management-provided catalogue starting prices. Final quotation, specification and availability are confirmed individually.')}</p>
    </main>;
  }

  return <main className="vehicle-configurator">
    <div className="config-top"><button className="config-back" onClick={onBack}><ArrowLeft size={16} />{tr('All vehicles')}</button><span className="eyebrow dark">TESLA MARKETS / VEHICLE DETAILS</span><span className="config-step">{String(activeSlide + 1).padStart(2, '0')} / {String(gallery.length).padStart(2, '0')} PHOTOS</span></div>
    <section className="config-layout">
      <div className="config-gallery">
        <div className="config-main-image"><button className="config-image-open" onClick={() => setViewerOpen(true)} aria-label="Open full-screen photo"><img key={gallery[activeSlide]} className="config-slide-image" src={gallery[activeSlide]} alt={selected.name + ' photo ' + (activeSlide + 1)} /><span className="config-expand-hint"><Maximize2 size={15} /> {tr('View full image')}</span></button>{gallery.length > 1 && <><button className="config-arrow config-prev" onClick={() => changeSlide(-1)} aria-label="Previous image"><ChevronLeft /></button><button className="config-arrow config-next" onClick={() => changeSlide(1)} aria-label="Next image"><ChevronRight /></button></>}</div>
        <div className="config-thumbs" aria-label={selected.name + ' image gallery'}>{gallery.map((src, index) => <button key={src} className={activeSlide === index ? 'selected' : ''} onClick={() => setSlide(index)} aria-label={tr('Show photo ') + (index + 1)}><img src={src} alt={selected.name + ' thumbnail ' + (index + 1)} loading="lazy" /><span>{String(index + 1).padStart(2, '0')}</span></button>)}</div>
        <p className="config-image-request">{tr('Tap the main photograph to open the full-screen viewer. Use the arrows or swipe to explore the gallery.')}</p>
      </div>
      <div className="config-options">
        <div className="eyebrow dark">{tr(selected.subtitle)}</div><h1>{selected.name}</h1>
        <div className="config-block"><div className="config-label">{tr('Choose your version')}</div><div className="config-choice-list">{selected.variants.map(item => {const offer=discountedVehiclePrice(item.price,item.discountPercent);return <button key={item.name} className={(variant?.name === item.name ? 'chosen ' : '') + (item.inviteOnly ? 'invite-choice' : '')} onClick={() => setVariantName(item.name)}><span>{item.name}{item.discountPercent&&<small className="vehicle-variant-discount">{item.discountPercent}% OFF</small>}</span><b>{offer!==null?<><del>{item.price}</del><strong>{vehicleMoney(offer)}</strong></>:item.price}</b></button>;})}</div></div>
        <div className="config-price">{variant?.price === 'Invite only' ? 'Invite only' : discountedVehiclePrice(variant?.price||'',variant?.discountPercent)!==null ? vehicleMoney(discountedVehiclePrice(variant?.price||'',variant?.discountPercent)!) : variant?.price}</div>
        {variant?.discountPercent&&<div className="vehicle-offer-summary"><span>{variant.discountPercent}% promotional discount</span><del>{variant.price}</del><b>{vehicleMoney(discountedVehiclePrice(variant.price,variant.discountPercent)!)}</b></div>}
        <small className="config-price-note">{tr(selected.priceNote)}</small>
        {selected.lease && <div className="config-lease-price">{tr('Lease pricing:')} <b>{tr(selected.lease)}</b></div>}
        <div className="config-block"><div className="config-label"><span><Palette size={16} /> Colour preference</span><b>{color}</b></div><div className="color-options">{selected.colors.map((choice, index) => <button key={tr(choice)} className={color === choice ? 'chosen' : ''} onClick={() => setColor(choice)} aria-label={tr(choice)}><i className={'swatch swatch-' + (index % 6)} /></button>)}</div><small>{tr('Preferences are requests only; confirm available finishes with management.')}</small></div>
        <div className="config-block"><div className="config-label"><span><SlidersHorizontal size={16} /> Wheel / configuration preference</span></div><div className="config-choice-list">{selected.wheels.map(option => <button key={tr(option)} className={wheel === option ? 'chosen' : ''} onClick={() => setWheel(option)}>{tr(option)}{wheel === option && <Check size={15} />}</button>)}</div></div>
        <div className="config-block"><div className="config-label">{tr('Vehicle information')}</div><div className="config-specs"><div><small>{tr('Range')}</small><b>{tr(selected.range)}</b></div><div><small>{tr('Performance')}</small><b>{tr(selected.performance)}</b></div><div><small>{tr('Drivetrain')}</small><b>{tr(selected.drivetrain)}</b></div></div><ul className="config-features">{selected.features.map(feature => <li key={tr(feature)}><Check size={15} />{tr(feature)}</li>)}</ul></div>
        <div className="config-block"><div className="config-label">{tr('Checkout preference')}</div><div className="config-choice-list"><button className={payment === 'Cash purchase enquiry' ? 'chosen' : ''} onClick={() => setPayment('Cash purchase enquiry')}>{tr('Cash')}</button><button className={payment === 'Lease enquiry' ? 'chosen' : ''} onClick={() => setPayment('Lease enquiry')}>{tr('Lease')}</button><button className={payment === 'Finance enquiry' ? 'chosen' : ''} onClick={() => setPayment('Finance enquiry')}>{tr('Finance')}</button></div></div>
        <div className="config-checkout-summary"><span>{tr('Selected vehicle')}</span><b>{selected.name} · {variant?.name}</b><span>Original catalogue price</span><del className="config-summary-original">{variant?.price}</del>{variant?.discountPercent ? <><span>Christmas promotional discount</span><b className="config-summary-discount">{variant.discountPercent}% OFF</b><span>Discounted offer price</span><strong className="config-summary-offer">{discountedVehiclePrice(variant.price,variant.discountPercent)!==null?vehicleMoney(discountedVehiclePrice(variant.price,variant.discountPercent)!):variant.price}</strong><small>You save {vehicleMoney(Number(variant.price.replace(/[^0-9.]/g,''))-(discountedVehiclePrice(variant.price,variant.discountPercent)||0))}</small></> : <><span>Offer price</span><strong>{variant?.price}</strong></>}{selected.lease && <small>{tr(selected.lease)}</small>}</div>
        <button type="button" className="btn config-share-link" onClick={() => void copyVehicleLink()} style={{display:'flex',alignItems:'center',justifyContent:'center',gap:8,width:'100%',marginTop:10,padding:'12px 16px',background:'transparent',border:'1px solid #999',borderRadius:6,color:'inherit',fontWeight:600,cursor:'pointer'}}><Copy size={15}/>{shareCopied ? 'Link copied' : 'Copy vehicle link'}</button>
        <button className="btn btn-dark config-submit" onClick={enquire}>{tr('Order now / Enquire')} <ArrowUpRight size={17} /></button>
      </div>
    </section>
    {viewerOpen && <div className="image-lightbox" role="dialog" aria-modal="true" aria-label={selected.name + ' full-screen image viewer'} onClick={() => setViewerOpen(false)} onTouchStart={event => setTouchStart(event.touches[0].clientX)} onTouchEnd={event => { if (touchStart === null) return; const delta = event.changedTouches[0].clientX - touchStart; if (Math.abs(delta) > 45) changeSlide(delta < 0 ? 1 : -1); setTouchStart(null); }}>
      <div className="lightbox-top"><span>{selected.name} <small>{String(activeSlide + 1).padStart(2, '0')} / {String(gallery.length).padStart(2, '0')}</small></span><button onClick={() => setViewerOpen(false)} aria-label="Close full-screen viewer"><X /></button></div>
      <button className="lightbox-arrow lightbox-left" onClick={event => { event.stopPropagation(); changeSlide(-1); }} aria-label="Previous image"><ChevronLeft /></button><img key={gallery[activeSlide]} className="lightbox-image" src={gallery[activeSlide]} alt={selected.name + ' full-size photo ' + (activeSlide + 1)} onClick={event => event.stopPropagation()} /><button className="lightbox-arrow lightbox-right" onClick={event => { event.stopPropagation(); changeSlide(1); }} aria-label="Next image"><ChevronRight /></button>
      <div className="lightbox-bottom" onClick={event => event.stopPropagation()}><div className="lightbox-progress"><i style={{ width: ((activeSlide + 1) / gallery.length * 100) + '%' }} /></div><div className="lightbox-thumbs">{gallery.map((src, index) => <button key={src} className={activeSlide === index ? 'active' : ''} onClick={() => setSlide(index)} aria-label={'Open photo ' + (index + 1)}><img src={src} alt="" /></button>)}</div></div>
    </div>}
  </main>;
}
