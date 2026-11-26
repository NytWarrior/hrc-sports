'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

type Availability = { unavailableHours: number[]; openingHour: number; closingHour: number; rates: { morningRate: number; afternoonRate: number; eveningRate: number }; logoDataUrl?: string; whatsappNumber?: string; phoneNumber?: string; instagramUrl?: string; googleMapsUrl?: string; googleMapsEmbedUrl?: string; gallery?: { imageUrl: string; title: string; description: string }[] };
type BookingResult = { message?: string; error?: string; booking?: { id: string; status: string; total: number } };
const GAME_TYPES = ['Friendly match', 'Practice session', 'Corporate game', 'Tournament / league'];
const DEFAULT_RATE = Math.max(0, Number(process.env.NEXT_PUBLIC_MORNING_HOURLY_RATE ?? 800) || 0);
function localDate(date = new Date()) { const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000); return local.toISOString().slice(0, 10); }
function hourLabel(hour: number) { const suffix = hour >= 12 ? 'PM' : 'AM'; const h = hour % 12 || 12; return `${String(h).padStart(2, '0')}:00 ${suffix}`; }
function prettyDate(date: string) { return date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Choose a date'; }
function dateKey(offset: number) { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + offset); return localDate(d); }
function dateCardLabel(value: string, offset: number) { if (offset === 0) return 'TODAY'; if (offset === 1) return 'TOMORROW'; return new Date(`${value}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase(); }
async function readApiJson(response: Response) {
  const text = await response.text();
  try { return JSON.parse(text); }
  catch {
    if (text.trimStart().startsWith('<!DOCTYPE') || text.trimStart().startsWith('<html')) {
      throw new Error(`The API returned an HTML page instead of JSON (HTTP ${response.status}). Make sure you are running the Next.js app with npm run dev, open the same localhost port, and check the terminal for route or build errors.`);
    }
    throw new Error(`The API returned an invalid response (HTTP ${response.status}). Check the Next.js terminal for errors.`);
  }
}

export default function HomePage() {
  const [date, setDate] = useState(localDate());
  const [showOtherDate, setShowOtherDate] = useState(false);
  const quickDates = useMemo(() => Array.from({ length: 7 }, (_, offset) => ({ value: dateKey(offset), offset })), []);
  const [selectedHours, setSelectedHours] = useState<number[]>([]);
  const [availability, setAvailability] = useState<Availability>({ unavailableHours: [], openingHour: 5, closingHour: 22, rates: { morningRate: DEFAULT_RATE, afternoonRate: DEFAULT_RATE, eveningRate: 1000 } });
  const [loadingSlots, setLoadingSlots] = useState(true);
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gameType, setGameType] = useState(GAME_TYPES[0]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [galleryStart, setGalleryStart] = useState(0);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const galleryItems = availability.gallery || [];
  const visibleGallery = Array.from({ length: Math.min(3, galleryItems.length) }, (_, offset) => ({ item: galleryItems[(galleryStart + offset) % galleryItems.length], actualIndex: (galleryStart + offset) % galleryItems.length })).filter(entry => Boolean(entry.item));
  const mapsEmbedUrl = availability.googleMapsEmbedUrl || (availability.googleMapsUrl?.includes('output=embed') ? availability.googleMapsUrl : '');
  const hours = useMemo(() => Array.from({ length: availability.closingHour - availability.openingHour + 1 }, (_, i) => i + availability.openingHour), [availability]);
  const selectedDuration = selectedHours.length;
  const priceParts = [{ label: 'Morning', start: 5, end: 11, rate: availability.rates.morningRate }, { label: 'Afternoon', start: 11, end: 17, rate: availability.rates.afternoonRate }, { label: 'Evening', start: 17, end: 22, rate: availability.rates.eveningRate }].map(c => ({ ...c, hours: selectedHours.filter(h => h >= c.start && h < c.end).length })).filter(c => c.hours > 0);
  const total = priceParts.reduce((sum, c) => sum + c.hours * c.rate, 0);

  const loadAvailability = useCallback(async (selectedDate: string) => {
    setLoadingSlots(true); setSelectedHours([]); setNotice(null);
    try {
      const response = await fetch(`/api/bookings?date=${encodeURIComponent(selectedDate)}`, { cache: 'no-store' });
      const data = await readApiJson(response);
      if (!response.ok) throw new Error(data.error || 'Could not load slots.');
      setAvailability(data);
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Could not load availability.' });
    } finally { setLoadingSlots(false); }
  }, []);
  useEffect(() => { void loadAvailability(date); }, [date, loadAvailability]);
  const isUnavailable = (hour: number) => availability.unavailableHours.includes(hour) || (date === localDate() && hour <= new Date().getHours());

  async function submitBooking(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(null);
    if (!selectedHours.length) { setNotice({ kind: 'error', text: 'Select at least one available time slot.' }); return; }
    setBusy(true);
    try {
      const response = await fetch('/api/bookings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ customerName, phone, email, gameType, date, selectedHours }) });
      const result: BookingResult = await readApiJson(response);
      if (!response.ok) throw new Error(result.error || 'Booking request failed.');
      const reference = result.booking?.id || 'Pending';
      const slotText = selectedHours.map(hourLabel).join(', ');
      const amount = (result.booking?.total ?? total).toLocaleString('en-IN');
      const whatsappNumber = (availability.whatsappNumber || '').replace(/\D/g, '');
      const message = `Hello HRC Sports, I want to book a turf slot.\n\nBooking reference: ${reference}\nName: ${customerName}\nPhone: ${phone}\nEmail: ${email || 'Not provided'}\nGame: ${gameType}\nDate: ${prettyDate(date)}\nSelected slots: ${slotText}\nEstimated amount: ₹${amount}\n\nPlease share your payment QR code and payment instructions. I understand the booking will be confirmed only after payment verification and your confirmation.`;
      setNotice({ kind: 'success', text: `Booking request ${reference} saved as pending. Opening WhatsApp to send your details…` });
      setCustomerName(''); setPhone(''); setEmail(''); setSelectedHours([]);
      if (whatsappNumber) { window.location.href = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`; }
      else { setNotice({ kind: 'error', text: 'Your request was saved, but HRC Sports has not configured its WhatsApp number yet. Please contact the turf directly.' }); }
      await loadAvailability(date);
    } catch (error) {
      setNotice({ kind: 'error', text: error instanceof Error ? error.message : 'Something went wrong.' });
      await loadAvailability(date);
    } finally { setBusy(false); }
  }

  return <>
    <header className="wrap nav"><a className="brand" href="#home">{availability.logoDataUrl ? <img className="brand-logo-image" src={availability.logoDataUrl} alt="HRC Sports logo"/> : <span className="mark">HRC</span>}<span>HRC SPORTS<small>PLAY YOUR GAME</small></span></a><nav className="links"><a href="#experience">The experience</a><a href="#booking">Book a slot</a><a href="#contact">Contact</a></nav><a className="btn" href="#booking">BOOK A TURF ↗</a></header>
    <main>
      <section className="hero" id="home"><div className="wrap hero-grid"><div><div className="eyebrow">Your next match starts here</div><h1>Bring your game.<br/><span>Own the pitch.</span></h1><p className="hero-copy">Good games start with great grounds. Grab your crew, pick your time, and make every over count at HRC Sports.</p><div className="actions"><a className="btn" href="#booking">Find your time slot ↗</a><a className="outline" href="#experience">Explore the turf ↓</a></div><p className="hero-note">● &nbsp; <strong>Made for match days</strong> · Friends, teams &amp; weekend leagues</p></div><div className="pitch" aria-label="Stylized cricket pitch illustration"><div className="pitch-lines"/><div className="pitch-strip"/><div className="stumps"/><div className="ball"/><div className="pitch-tag">Your turf. Your rules.</div></div></div></section>
      <div className="wrap stats"><div className="stat"><strong>60 min</strong><span>Flexible booking slots</span></div><div className="stat"><strong>Day + Night</strong><span>Choose your game time</span></div><div className="stat"><strong>All skill levels</strong><span>Bring your whole team</span></div></div>
      <section className="section" id="booking"><div className="wrap"><div className="section-head"><div><div className="kicker">Make it official</div><h2>Book your next innings.</h2></div><p className="desc">Choose a date and free slots, then send your booking details to HRC Sports on WhatsApp. Your slots are confirmed only after payment verification.</p></div>
        <div className="booking-grid"><form className="panel" onSubmit={submitBooking}><div className="panel-head"><h3>Choose your slot</h3><span className="step">STEP 01 / 02</span></div>
          <div className="date-picker-section"><div className="date-picker-heading"><label>2. Select match date</label><button type="button" className="other-date-toggle" onClick={() => setShowOtherDate(value => !value)} aria-expanded={showOtherDate}>▦ &nbsp; {showOtherDate ? 'Hide calendar' : '+ Other Date'}</button></div><div className="date-cards">{quickDates.map(({ value, offset }) => { const d = new Date(`${value}T12:00:00`); const active = date === value; return <button type="button" key={value} className={`date-card ${active ? 'active' : ''}`} aria-pressed={active} onClick={() => { setDate(value); setShowOtherDate(false); }}><span className="date-card-day">{dateCardLabel(value, offset)}</span><strong>{d.getDate()}</strong><span className="date-card-month">{d.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</span></button>; })}</div>{showOtherDate && <div className="other-date-field"><label htmlFor="date">Choose another date</label><input className="field" id="date" type="date" min={localDate()} value={date} required onChange={e => setDate(e.target.value)}/></div>}</div>
          <div className="slot-head"><span>3. Select your time slots</span><span style={{ color: '#68756c', fontWeight: 500 }}>{loadingSlots ? 'Checking…' : `${selectedHours.length} slot(s) selected · Tap to add/remove`}</span></div>
          <div className="slots" aria-label="Available time slots">{hours.slice(0, -1).map(hour => { const unavailable = isUnavailable(hour); const selected = selectedHours.includes(hour); return <button key={hour} type="button" className={`slot ${selected ? 'selected' : ''} ${unavailable ? 'unavailable' : ''}`} disabled={loadingSlots || unavailable} aria-pressed={selected} onClick={() => setSelectedHours(old => selected ? old.filter(h => h !== hour) : [...old, hour].sort((a,b) => a-b))}><strong>{hourLabel(hour)}</strong><span>{unavailable ? 'Unavailable' : selected ? '✓ Selected' : '+ Select slot'}</span></button>; })}</div>
          <div className="form-fields"><div className="field-wrap"><label htmlFor="name">Your name</label><input className="field" id="name" value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Full name" autoComplete="name" minLength={2} maxLength={90} required/></div><div className="field-wrap"><label htmlFor="phone">Phone number</label><input className="field" id="phone" value={phone} onChange={e => setPhone(e.target.value)} placeholder="10-digit mobile" autoComplete="tel" type="tel" required/></div><div className="field-wrap full"><label htmlFor="email">Email (optional)</label><input className="field" id="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" type="email"/></div><div className="field-wrap full"><label htmlFor="game">What are you planning?</label><select className="field" id="game" value={gameType} onChange={e => setGameType(e.target.value)}>{GAME_TYPES.map(game => <option key={game}>{game}</option>)}</select></div></div>
          {notice && <div className={`notice ${notice.kind === 'error' ? 'error' : ''}`} role="status">{notice.text}</div>}
          <div style={{ marginTop: 18 }}><button className="btn" type="submit" disabled={busy || loadingSlots} style={{ width: '100%' }}>{busy ? 'Sending request…' : 'Request this booking ↗'}</button></div>
        </form>
        <aside className="panel summary"><div className="summary-top"><small>Your match, your moment</small><h3>Booking summary</h3><p>Review your details before sending a request to HRC Sports.</p></div><div className="line"><span>Date</span><strong>{prettyDate(date)}</strong></div><div className="line"><span>Time</span><strong>{selectedHours.length ? selectedHours.map(hourLabel).join(', ') : 'Select time slots'}</strong></div><div className="line"><span>Duration</span><strong>{selectedDuration ? `${selectedDuration} hour(s)` : '—'}</strong></div>{priceParts.map(c => <div className="line" key={c.label}><span>{c.label} · {c.hours}h × ₹{c.rate.toLocaleString('en-IN')}</span><strong>₹{(c.hours*c.rate).toLocaleString('en-IN')}</strong></div>)}<div className="total"><span>Estimated total</span><strong>₹{total.toLocaleString('en-IN')}</strong></div><p className="hint">Your request opens WhatsApp with the booking details. Slots are blocked only after HRC Sports verifies payment and confirms your booking. Prices and opening hours can be changed in the project configuration.</p></aside></div>
      </div></section>
      <section className="section experience-section" id="experience"><div className="wrap"><div className="section-head"><div><div className="kicker">The HRC experience</div><h2>Inside the game.</h2></div><p className="desc">A look at the ground, the facilities and the moments that make every match special.</p></div>{galleryItems.length ? <><div className="experience-gallery">{visibleGallery.map(({ item, actualIndex }) => { const optimized = item.imageUrl.includes('/upload/') ? item.imageUrl.replace('/upload/', '/upload/f_auto,q_auto,w_900,h_1200,c_fill,g_auto/') : item.imageUrl; return <article className="gallery-card" key={`${item.imageUrl}-${actualIndex}`}><img src={optimized} alt={item.title || 'HRC Sports turf gallery'} loading="lazy"/><button type="button" className="gallery-expand" aria-label="View image full screen" onClick={() => setLightboxIndex(actualIndex)}>↗</button>{(item.title || item.description) && <div className="gallery-overlay">{item.title && <h3>{item.title}</h3>}{item.description && <p>{item.description}</p>}</div>}</article>; })}</div>{galleryItems.length > 1 && <div className="gallery-controls"><button type="button" className="gallery-arrow" onClick={() => setGalleryStart(start => (start - 1 + galleryItems.length) % galleryItems.length)} aria-label="Previous gallery image">←</button><div className="gallery-dots" role="group" aria-label="Choose gallery image">{galleryItems.map((_, index) => <button key={index} type="button" className={`gallery-dot${index === galleryStart ? ' is-active' : ''}`} onClick={() => setGalleryStart(index)} aria-label={`Show gallery image ${index + 1}`} aria-current={index === galleryStart ? 'true' : undefined}/>)}</div><button type="button" className="gallery-arrow" onClick={() => setGalleryStart(start => (start + 1) % galleryItems.length)} aria-label="Next gallery image">→</button></div>}</> : <div className="gallery-empty">HRC Sports gallery coming soon.</div>}</div></section>
      {lightboxIndex !== null && galleryItems[lightboxIndex] && <div className="gallery-lightbox" role="dialog" aria-modal="true" aria-label="Gallery image viewer" onClick={() => setLightboxIndex(null)}><button type="button" className="lightbox-close" aria-label="Close full image" onClick={() => setLightboxIndex(null)}>×</button><button type="button" className="lightbox-nav lightbox-prev" aria-label="Previous image" onClick={event => { event.stopPropagation(); setLightboxIndex(index => index === null ? 0 : (index - 1 + galleryItems.length) % galleryItems.length); }}>‹</button><img src={galleryItems[lightboxIndex].imageUrl.includes('/upload/') ? galleryItems[lightboxIndex].imageUrl.replace('/upload/', '/upload/f_auto,q_auto,w_1800,h_1800,c_limit/') : galleryItems[lightboxIndex].imageUrl} alt={galleryItems[lightboxIndex].title || 'HRC Sports gallery image'} onClick={event => event.stopPropagation()}/><button type="button" className="lightbox-nav lightbox-next" aria-label="Next image" onClick={event => { event.stopPropagation(); setLightboxIndex(index => index === null ? 0 : (index + 1) % galleryItems.length); }}>›</button></div>}
      <section className="section contact-section" id="contact"><div className="wrap"><div className="contact-layout"><div className="contact-info"><div className="kicker">Find us · Say hello</div><h2>Come play<br/><span>at HRC Sports.</span></h2><p className="contact-intro">Questions, bookings or directions — reach out and we'll help you get on the pitch.</p><div className="contact-links">{availability.whatsappNumber && <a className="contact-link" href={`https://wa.me/${availability.whatsappNumber.replace(/\D/g,'')}`} target="_blank" rel="noreferrer"><span className="contact-icon">◉</span><span><strong>WhatsApp</strong><small>Chat with our team</small></span><b>↗</b></a>}{availability.phoneNumber && <a className="contact-link" href={`tel:${availability.phoneNumber}`}><span className="contact-icon">⌕</span><span><strong>Call us</strong><small>{availability.phoneNumber}</small></span><b>↗</b></a>}{availability.instagramUrl && <a className="contact-link" href={availability.instagramUrl} target="_blank" rel="noreferrer"><span className="contact-icon">◎</span><span><strong>Instagram</strong><small>Follow the HRC moments</small></span><b>↗</b></a>}{availability.googleMapsUrl && <a className="contact-link" href={availability.googleMapsUrl} target="_blank" rel="noreferrer"><span className="contact-icon">⌖</span><span><strong>Get directions</strong><small>Open in Google Maps</small></span><b>↗</b></a>}</div></div><div className="contact-map-wrap"><div className="map-heading"><span><i/> HRC SPORTS LOCATION</span>{availability.googleMapsUrl && <a href={availability.googleMapsUrl} target="_blank" rel="noreferrer">Open map ↗</a>}</div>{mapsEmbedUrl ? <iframe className="contact-map" src={mapsEmbedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen title="HRC Sports location map"/> : <div className="map-placeholder"><span className="map-pin">⌖</span><strong>Find HRC Sports</strong><p>Add a Google Maps Embed URL in Admin to show the live map here.</p>{availability.googleMapsUrl && <a className="btn" href={availability.googleMapsUrl} target="_blank" rel="noreferrer">Open directions ↗</a>}</div>}</div></div></div></section>
    </main>
    <footer><div className="wrap footer-row"><a className="brand" href="#home">{availability.logoDataUrl ? <img className="brand-logo-image" src={availability.logoDataUrl} alt="HRC Sports logo"/> : <span className="mark">HRC</span>}<span>HRC SPORTS<small>PLAY YOUR GAME</small></span></a><span>© {new Date().getFullYear()} HRC Sports · Built for the love of cricket.</span><a href="#home">Back to top ↑</a></div></footer>
  </>;
}
