import React from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDestinationBySlug } from '../../../lib/destinations';

interface DestinationPageProps { params: { slug: string } }

export default async function DestinationPage({ params }: DestinationPageProps) {
  const destination = await getDestinationBySlug(params.slug);
  if (!destination) notFound();

  const cover = destination.images?.find((image) => image.isCover) ?? destination.images?.[0];
  const coordinates = destination.location?.coordinates;
  const mapUrl = coordinates?.length === 2
    ? `https://www.google.com/maps/search/?api=1&query=${coordinates[1]},${coordinates[0]}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination.address)}`;

  return (
    <main className="site-shell">
      <div className="container">
        <header className="site-header">
          <Link className="wordmark" href="/"><span className="brand-mark" aria-hidden="true">↗</span>GoAlong</Link>
          <nav className="header-links"><Link href="/#discover">Discover</Link><Link href="/#districts">Districts</Link></nav>
        </header>
        <div className="detail-hero"><div className="breadcrumb"><Link href="/">Home</Link> / <Link href={`/?district=${encodeURIComponent(destination.district)}`}>{destination.district}</Link> / {destination.name}</div></div>
        <div className="detail-layout">
          <article className="detail-panel">
            <div className="destination-meta">{destination.district}{destination.locality ? ` · ${destination.locality}` : ''}</div>
            <h1>{destination.name}</h1>
            {destination.shortDescription ? <p><strong>{destination.shortDescription}</strong></p> : null}
            {cover?.url ? <img className="detail-cover" src={cover.url} alt={cover.caption || destination.name} /> : null}
            <p>{destination.description}</p>
            {destination.facilities?.length ? <><h2>Facilities and features</h2><p>{destination.facilities.join(' · ')}</p></> : null}
            <a className="primary-button" href={mapUrl} target="_blank" rel="noreferrer">Open directions ↗</a>
          </article>
          <aside className="info-panel">
            <h2>Plan your visit</h2>
            <div className="info-row"><small>Location</small><strong>{destination.address}</strong></div>
            <div className="info-row"><small>Best time to visit</small><strong>{destination.bestTimeToVisit || 'Confirm locally before travelling'}</strong></div>
            <div className="info-row"><small>Entry fee</small><strong>{destination.entryFee?.isFree === false ? `${destination.entryFee.currency || 'INR'} ${destination.entryFee.amount ?? '—'}` : 'No fee listed'}</strong></div>
            <p style={{ color: '#65736b', fontSize: 12, lineHeight: 1.6 }}>Opening hours, access conditions and fees can change. Confirm details with the local operator or authority before setting out.</p>
          </aside>
        </div>
        <footer className="site-footer">© {new Date().getFullYear()} GoAlong · Independent travel discovery platform.</footer>
      </div>
    </main>
  );
}
