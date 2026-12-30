'use client';
import Link from 'next/link';
export default function ErrorPage({reset}:{reset:()=>void}){return <main className="shell"><div className="emptycard"><h1>We couldn’t load this page.</h1><p>Your saved rides are still available. Check your connection and try again.</p><button className="primary" onClick={reset}>Try again</button><Link className="outline" href="/">Return to rides</Link></div></main>}
