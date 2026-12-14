import React from 'react';
import Link from 'next/link';
import { KERALA_DISTRICTS } from '@keram/constants';
import { getDestinationCategories, getDestinations } from '../lib/destinations';

interface HomePageProps {
  searchParams?: { q?: string; district?: string; categoryId?: string };
}

export default async function WebHomePage({ searchParams = {} }: HomePageProps) {
  const q = typeof searchParams.q === 'string' ? searchParams.q : '';
  const district = typeof searchParams.district === 'string' ? searchParams.district : 'Malappuram';
  const categoryId = typeof searchParams.categoryId === 'string' ? searchParams.categoryId : '';
  const [destinations, categories] = await Promise.all([
    getDestinations({ q, district, categoryId, limit: 12 }),
    getDestinationCategories(),
  ]);

  return (
    <main className="site-shell">
      <div className="container">
        <header className="site-header">
          <Link className="wordmark" href="/" aria-label="GoAlong home">
            <span className="brand-mark" aria-hidden="true">↗</span>GoAlong
          </Link>
          <nav className="header-links" aria-label="Main navigation">
            <a href="#discover">Discover</a>
            <a href="#districts">Districts</a>
            <a href="mailto:hello@goalong.in">Contact</a>
          </nav>
        </header>

        <section className="hero">
          <div className="container hero-content">
            <p className="eyebrow">Your local guide to somewhere new</p>
            <h1>Where do you want to go next?</h1>
            <p className="hero-copy">Find the places you didn’t know were waiting nearby. Explore hidden corners, local favourites and memorable experiences across Kerala.</p>
            <form className="search-panel" action="/" method="get">
              <input aria-label="Search destinations" type="search" name="q" defaultValue={q} placeholder="Search waterfalls, viewpoints, beaches…" />
              <select aria-label="Choose a district" name="district" defaultValue={district}>
                <option value="">All Kerala</option>
                {KERALA_DISTRICTS.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              <select aria-label="Choose a category" name="categoryId" defaultValue={categoryId}>
                <option value="">All experiences</option>
                {categories.map((category) => <option key={category._id} value={category._id}>{category.name}</option>)}
              </select>
              <button type="submit">Explore places</button>
            </form>
          </div>
        </section>

        <section className="section" id="discover">
          <div className="section-heading">
            <div>
              <h2>{district ? `Explore ${district}` : 'Explore Kerala'}</h2>
              <p>{q ? `Places matching “${q}”` : 'Start close to home. Find a new reason to step out.'}</p>
            </div>
            <a className="text-link" href="#districts">Browse districts ↗</a>
          </div>

          {destinations.length > 0 ? (
            <div className="destination-grid">
              {destinations.map((destination) => {
                const cover = destination.images?.find((image) => image.isCover) ?? destination.images?.[0];
                return (
                  <Link className="destination-card" href={`/destinations/${encodeURIComponent(destination.slug)}`} key={destination.slug}>
                    <div className="destination-image">
                      {cover?.url ? <img src={cover.url} alt={cover.caption || destination.name} loading="lazy" /> : <span aria-hidden="true">⌁</span>}
                    </div>
                    <div className="destination-body">
                      <div className="destination-meta"><span>{destination.district}</span>{destination.locality ? <span>· {destination.locality}</span> : null}</div>
                      <h3>{destination.name}</h3>
                      <p>{destination.shortDescription || destination.description}</p>
                      <div className="card-footer"><span>{destination.entryFee?.isFree === false ? `From ₹${destination.entryFee.amount ?? 0}` : 'Check local access details'}</span><span>View place ↗</span></div>
                    </div>
                  </Link>
                );
              })}
            </div>
          ) : (
            <div className="empty-state">
              <h3>{q ? 'No matching places found yet' : 'We’re mapping this area'}</h3>
              <p>Our destination catalogue is being verified. Try another district or clear your filters while we add more local discoveries.</p>
              <a className="text-link" href="/">Clear search and filters ↗</a>
            </div>
          )}
        </section>

        <section className="section" id="districts">
          <div className="section-heading">
            <div><h2>Explore by district</h2><p>One state. Fourteen districts. Countless reasons to explore.</p></div>
          </div>
          <div className="district-grid">
            {KERALA_DISTRICTS.map((name) => (
              <Link className={`district-chip${name === district ? ' active' : ''}`} href={`/?district=${encodeURIComponent(name)}`} key={name}>{name}</Link>
            ))}
          </div>
        </section>

        <section className="callout">
          <div><h2>Know a place we should discover?</h2><p>Help local travellers find places worth caring for. Destination suggestions will be reviewed before they appear on GoAlong.</p></div>
          <a className="primary-button" href="mailto:hello@goalong.in?subject=Suggest%20a%20destination">Suggest a destination</a>
        </section>

        <footer className="site-footer">© {new Date().getFullYear()} GoAlong. An independent travel discovery platform. Not affiliated with Kerala Tourism or any government department.</footer>
      </div>
    </main>
  );
}
