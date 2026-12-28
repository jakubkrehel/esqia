export default function Pixels() {
  return (
    <div
      aria-hidden="true"
      className="preview-code select-none"
      data-media-block=""
    >
      <svg className="block w-full" viewBox="0 0 584 292">
        <defs>
          <pattern
            height="24"
            id="pixel-grid"
            patternUnits="userSpaceOnUse"
            width="24"
            x="-6"
            y="-8"
          >
            <rect className="fill-line-faint" height="20" width="20" />
          </pattern>
        </defs>
        <rect fill="url(#pixel-grid)" height="292" width="584" />
        <g className="fill-ink-primary" transform="translate(210 88)">
          {[0, 1, 2, 3, 4].map((row) => (
            <g key={row} transform={`translate(0 ${row * 24})`}>
              {(row === 0 || row === 2 || row === 4) && (
                <>
                  <rect height="20" width="20" />
                  <rect height="20" width="20" x="144" />
                </>
              )}
              {row > 0 && row < 4 && (
                <>
                  <rect height="20" width="20" x="24" />
                  <rect height="20" width="20" x="120" />
                </>
              )}
              <rect className="graphic-caret" height="20" width="20" x="72" />
            </g>
          ))}
        </g>
      </svg>
    </div>
  );
}
