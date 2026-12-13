import { useState } from 'react';
import { ArrowUpRight, ChevronDown, LoaderCircle, Search } from 'lucide-react';
import { parseWatchLink } from '../services/watchLink.js';
import { platformText } from './Playback.jsx';

export default function SearchPanel({ selected, status, searchRequest }) {
  const [query, setQuery] = useState('');
  const [site, setSite] = useState('');
  const [page, setPage] = useState(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const platform = site || selected?.platform || 'youtube';
  const ready = status === 'connected' && selected?.online;
  const watchLink = parseWatchLink(query);
  const tooLong = !watchLink && query.trim().length > 120;

  async function search(event) {
    event.preventDefault();
    const term = query.trim();
    if (!term || pending || !ready || tooLong) return;
    if (watchLink) {
      setPage(null);
      await openResult(watchLink, watchLink.platform);
      return;
    }
    setSite(platform);
    setPending('query');
    setPage(null);
    setError('');
    setMessage('');
    try {
      const { results } = await searchRequest('search:query', { query: term, platform });
      setPage({ term, platform, results });
    } catch (err) {
      setError(err.message);
    } finally {
      setPending('');
    }
  }

  async function openResult({ videoId, title }, resultPlatform) {
    setPending(videoId);
    setError('');
    setMessage('');
    try {
      await searchRequest('search:open', { videoId, platform: resultPlatform });
      setMessage((title ? 'Opened “' + title + '”' : 'Opened the video') + ' on ' + selected.name + '.');
      if (!title) setQuery('');
    } catch (err) {
      setError(err.message);
    } finally {
      setPending('');
    }
  }

  return <details className="panel search-panel">
    <summary><Search size={17} aria-hidden="true" /> Search <ChevronDown size={17} aria-hidden="true" /></summary>
    <div className="search-inner">
      {!ready && <p className="search-message">Select an online desktop to search.</p>}
      <form onSubmit={search}>
        <input type="search" aria-label="Search or paste a YouTube link" placeholder="Search or paste a YouTube link"
          maxLength={600} required value={query} disabled={!ready || Boolean(pending)}
          onChange={(event) => setQuery(event.target.value)} />
        <select aria-label="Search platform" value={platform} disabled={!ready || Boolean(pending) || Boolean(watchLink)}
          onChange={(event) => setSite(event.target.value)}>
          {Object.entries(platformText).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <button className="search-submit" type="submit" disabled={!ready || Boolean(pending) || !query.trim() || tooLong}>
          {pending === 'query'
            ? <><LoaderCircle size={16} className="spin" aria-hidden="true" /> Searching…</>
            : watchLink ? 'Open link' : 'Search'}
        </button>
      </form>
      {tooLong && <p className="search-message">Use up to 120 characters for a search term.</p>}
      {error && <p className="pair-error" role="alert">{error}</p>}
      {message && <p className="search-message" role="status">{message}</p>}
      {pending === 'query' && <p className="search-message" role="status">Searching on {selected.name}…</p>}
      {page && <div className="search-results">
        <p className="search-message" role="status">{page.results.length
          ? `Results for “${page.term}” on ${platformText[page.platform]}`
          : `No video or song results for “${page.term}” on ${platformText[page.platform]}.`}</p>
        {!!page.results.length && <ul>
          {page.results.map((item) => <li key={item.videoId}>
            <button type="button" className="search-result" aria-label={'Open ' + item.title + ' on desktop'}
              disabled={!ready || Boolean(pending)} onClick={() => openResult(item, page.platform)}>
              <span><strong>{item.title}</strong>{item.artist && <small>{item.artist}</small>}</span>
              {pending === item.videoId
                ? <LoaderCircle size={18} className="spin" aria-hidden="true" />
                : <ArrowUpRight size={18} aria-hidden="true" />}
            </button>
          </li>)}
        </ul>}
      </div>}
    </div>
  </details>;
}
