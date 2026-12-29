import React from 'react';
import { Search } from 'lucide-react';

export function SectionTitle({ icon: Icon, children, id }) {
  return <h2 className="section-title" id={id}>
    <span className="icon-tile"><Icon size={22} aria-hidden /></span>{children}
  </h2>;
}

export function SearchField({ label, hideLabel, ...props }) {
  return <label className="quick-search">
    {!hideLabel && label}
    <span className="search-input">
      <Search size={20} aria-hidden />
      <input type="search" aria-label={label} {...props} />
    </span>
  </label>;
}

export function SummaryFigures({ items }) {
  return <dl className="summary-figures">
    {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
  </dl>;
}
