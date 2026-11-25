/**
 * A thin decorative band inspired by Ndop cloth: the indigo-and-white resist-dyed
 * fabric of Cameroon's Grassfields (North-West region). It is our main "subtle
 * Cameroon touch": a few pixels tall, purely decorative, and drawn in code so it
 * costs almost nothing to download.
 */
export function NdopStrip({ height = 12 }: { height?: number }) {
  return (
    <svg
      className="ndop-strip"
      width="100%"
      height={height}
      aria-hidden="true" // decoration only: screen readers skip it
      focusable="false"
    >
      <defs>
        <pattern id="ndop" width="24" height="12" patternUnits="userSpaceOnUse">
          <rect width="24" height="12" fill="var(--indigo)" />
          {/* diamond */}
          <path d="M6 2 L10 6 L6 10 L2 6 Z" fill="none" stroke="var(--cream)" strokeWidth="1.2" />
          {/* dot pair */}
          <circle cx="16" cy="4" r="1.2" fill="var(--cream)" />
          <circle cx="16" cy="8" r="1.2" fill="var(--cream)" />
          {/* thin divider line */}
          <rect x="21" y="1" width="1" height="10" fill="var(--cream)" opacity="0.6" />
        </pattern>
      </defs>
      <rect width="100%" height={height} fill="url(#ndop)" />
    </svg>
  );
}
