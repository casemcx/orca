// Styles for the HTML panel. Surfaces and text come from Orca's `--orca-*` tokens; the few hues
// (branch sources, notice tones) are fixed per color scheme, because no token carries them.
export const PANEL_STYLE = `
  :root {
    --radius: var(--orca-radius, 0.625rem);
    --control: calc(var(--radius) - 2px);
    --mono: var(--orca-font-mono, ui-monospace, monospace);
    /* Branch sources, in the hues Orca's Graph uses for refs. */
    --c-local: #3794ff;
    --c-remote-1: #b66dff;
    --c-remote-2: #40b0a6;
    --c-remote-3: #ea5c00;
    --c-remote-4: #ec4899;
    /* Notice tones, in the hues Orca's git decorations use. */
    --c-ok: #73c991;
    --c-warn: #e2c08d;
    --c-danger: #c74e39;
  }
  html.light {
    --c-local: #007acc;
    --c-remote-1: #7c3aed;
    --c-remote-2: #0f766e;
    --c-remote-3: #c2410c;
    --c-remote-4: #be185d;
    --c-ok: #007100;
    --c-warn: #895503;
    --c-danger: #ad0707;
  }
  html, body { margin: 0; height: 100%; }
  body {
    font: 13px/1.45 var(--orca-font-sans, system-ui, sans-serif);
    color: var(--orca-foreground);
    background: var(--orca-background);
  }
  #root { padding: 12px; }
  button { font: inherit; color: inherit; }
  .head { display: flex; align-items: center; gap: 8px; height: 24px; margin-bottom: 8px; }
  .title { margin: 0; font-size: 14px; font-weight: 600; }
  .tools { display: flex; align-items: center; gap: 4px; margin-left: auto; }
  .icon-btn {
    display: inline-flex; flex: none; align-items: center; justify-content: center;
    width: 24px; height: 24px; padding: 0; border: 0; border-radius: var(--control);
    background: transparent; color: var(--orca-muted-foreground); cursor: pointer;
  }
  .icon-btn.sm { width: 20px; height: 20px; }
  .icon-btn:hover:enabled { background: var(--orca-accent); color: var(--orca-accent-foreground); }
  .icon-btn:disabled { cursor: default; }
  .ic {
    flex: none; width: 14px; height: 14px; fill: none; stroke: currentColor;
    stroke-width: 2; stroke-linecap: round; stroke-linejoin: round;
  }
  .ic.sm { width: 12px; height: 12px; }
  .spin { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @media (prefers-reduced-motion: reduce) { .spin { animation: none; } }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

  .notice {
    display: flex; align-items: flex-start; gap: 8px; margin: 0 0 8px; padding: 6px 4px 6px 8px;
    border-left: 2px solid var(--tone, var(--orca-muted-foreground));
    border-radius: 0 var(--control) var(--control) 0;
    background: color-mix(in srgb, var(--tone, var(--orca-muted-foreground)) 9%, transparent);
    font-size: 12px;
  }
  .notice .ic { margin-top: 2px; color: var(--tone, var(--orca-muted-foreground)); }
  .notice p { flex: 1 1 auto; min-width: 0; margin: 0; overflow-wrap: anywhere; }
  .notice.success { --tone: var(--c-ok); }
  .notice.warning { --tone: var(--c-warn); }
  .notice.danger { --tone: var(--c-danger); }
  .notice .btn { margin-top: 2px; }
  .empty {
    display: flex; align-items: flex-start; gap: 8px; padding: 6px 8px;
    color: var(--orca-muted-foreground); font-size: 12px;
  }
  .empty .ic { margin-top: 2px; }
  .empty p { margin: 0; }
  .empty b { display: block; color: var(--orca-foreground); font-size: 13px; font-weight: 600; }

  details { position: relative; margin: 6px 0 0; }
  details:first-of-type { margin-top: 0; }
  summary {
    position: sticky; top: 0; z-index: 2;
    display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 8px;
    border-radius: var(--control); background: var(--orca-background); color: var(--source);
    font-size: 11px; font-weight: 600; letter-spacing: 0.05em;
    list-style: none; text-transform: uppercase; cursor: pointer; user-select: none;
  }
  summary::-webkit-details-marker { display: none; }
  details:not([open]) > summary > .ic:first-child { transform: rotate(-90deg); }
  .count { margin-left: auto; font-weight: 400; letter-spacing: 0; }
  details[data-group='local'] { --source: var(--c-local); }
  details[data-remote='1'] { --source: var(--c-remote-1); }
  details[data-remote='2'] { --source: var(--c-remote-2); }
  details[data-remote='3'] { --source: var(--c-remote-3); }
  details[data-remote='4'] { --source: var(--c-remote-4); }
  /* A rail ties the rows to their source; a row with a fill covers it. */
  details::after {
    position: absolute; top: 28px; bottom: 12px; left: 13px; width: 1px;
    background: color-mix(in srgb, var(--source) 45%, transparent); content: '';
  }
  details:not([open])::after { display: none; }

  .row {
    position: relative; z-index: 1; display: flex; align-items: center; gap: 8px;
    height: 28px; padding: 0 8px 0 26px; border-radius: var(--control); cursor: default;
  }
  .row:hover, .row.selected, .row[data-current] {
    background: var(--orca-accent); color: var(--orca-accent-foreground);
  }
  .row.selected { box-shadow: inset 0 0 0 1px var(--orca-ring); }
  .row .name {
    flex: 1 1 auto; min-width: 0; overflow: hidden; font-family: var(--mono); font-size: 13px;
    text-overflow: ellipsis; white-space: nowrap;
  }
  /* Remote rows step back: the local branches are what you act on most. */
  details:not([data-group='local']) .row .name { color: var(--orca-muted-foreground); }
  .row .meta {
    display: inline-flex; flex: none; align-items: center; gap: 6px;
    color: var(--orca-muted-foreground); font-size: 11px;
  }
  .row .meta .n { display: inline-flex; align-items: center; gap: 2px; }
  .row .meta .ic { width: 10px; height: 10px; }
  .row .more { opacity: 0; }
  .row:hover .more, .row.selected .more { opacity: 1; }
  .row:focus-visible, summary:focus-visible, .icon-btn:focus-visible, .item:focus-visible, .btn:focus-visible {
    outline: 2px solid var(--orca-ring); outline-offset: -2px;
  }

  .menu {
    position: fixed; z-index: 10; min-width: 220px; max-width: 320px; padding: 4px;
    border: 1px solid color-mix(in srgb, var(--orca-popover-foreground) 14%, transparent);
    border-radius: var(--radius); background: var(--orca-popover); color: var(--orca-popover-foreground);
    box-shadow: 0 8px 24px -8px rgb(0 0 0 / 0.35);
  }
  .menu .m-head { padding: 6px 8px 4px; }
  .menu .m-name, .menu .m-title { display: block; font-weight: 600; overflow-wrap: anywhere; }
  .menu .m-name { font-family: var(--mono); font-size: 12px; }
  .menu .m-note {
    display: flex; align-items: flex-start; gap: 6px; margin-top: 2px;
    color: var(--orca-muted-foreground); font-size: 12px; overflow-wrap: anywhere;
  }
  .menu .m-note .ic { margin-top: 3px; }
  .menu .m-note.success .ic { color: var(--c-ok); }
  .menu .m-note.warning .ic { color: var(--c-warn); }
  .menu .m-note.danger { color: var(--orca-destructive); }
  .item {
    display: block; width: 100%; padding: 6px 8px; border: 0; text-align: left;
    border-radius: var(--control); background: transparent; cursor: pointer;
  }
  .item:hover:enabled { background: var(--orca-accent); color: var(--orca-accent-foreground); }
  .item:disabled { color: var(--orca-muted-foreground); cursor: default; }
  .menu .actions { display: flex; gap: 6px; padding: 6px 8px; }
  .btn {
    height: 26px; padding: 0 10px; border: 1px solid var(--orca-border); border-radius: var(--control);
    background: var(--orca-secondary); color: var(--orca-secondary-foreground); font-size: 12px; cursor: pointer;
  }
  .btn.primary { border-color: transparent; background: var(--orca-primary); color: var(--orca-primary-foreground); }
  .btn.danger { border-color: transparent; background: var(--orca-destructive); color: var(--orca-destructive-foreground); }
  .btn.ghost { border-color: transparent; background: transparent; }
  .btn.ghost:hover:enabled { background: var(--orca-accent); }
  .btn:disabled { opacity: 0.6; cursor: default; }
  .sync {
    display: flex; align-items: center; justify-content: center;
    width: 100%; height: 32px; margin: 0 0 8px; font-weight: 600;
  }
`
