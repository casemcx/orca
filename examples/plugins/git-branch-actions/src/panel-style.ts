// Styles for the HTML panel. Only Orca's `--orca-*` tokens, no colours of its own.
export const PANEL_STYLE = `
  html, body { margin: 0; height: 100%; }
  body {
    font: 13px/1.45 var(--orca-font-sans, system-ui, sans-serif);
    color: var(--orca-foreground);
    background: var(--orca-background);
  }
  #root { padding: 12px; }
  .head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .title { margin: 0; font-size: 14px; font-weight: 600; }
  .muted { color: var(--orca-muted-foreground); font-size: 12px; }
  button { font: inherit; color: inherit; }
  .icon {
    padding: 2px 8px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px);
    background: var(--orca-secondary); cursor: pointer;
  }
  .icon:disabled { color: var(--orca-muted-foreground); cursor: default; }
  .banner {
    margin: 8px 0; padding: 8px 10px; border: 1px solid var(--orca-border);
    border-left: 3px solid var(--orca-muted-foreground); border-radius: var(--orca-radius, 6px);
    background: var(--orca-card); white-space: pre-wrap; overflow-wrap: anywhere;
  }
  .banner.success { border-left-color: var(--orca-primary); }
  .banner.danger { border-left-color: var(--orca-destructive); }
  details { margin: 4px 0; }
  summary { padding: 2px 0; color: var(--orca-muted-foreground); cursor: pointer; user-select: none; }
  .row {
    display: flex; align-items: baseline; gap: 8px; padding: 3px 8px 3px 20px;
    border-radius: var(--orca-radius, 6px); cursor: default;
  }
  .row:hover, .row.selected { background: var(--orca-accent); color: var(--orca-accent-foreground); }
  .row .note { color: var(--orca-muted-foreground); font-size: 12px; }
  .row:focus-visible, .item:focus-visible, .icon:focus-visible, .btn:focus-visible {
    outline: 2px solid var(--orca-ring); outline-offset: 1px;
  }
  .menu {
    position: fixed; z-index: 10; min-width: 220px; max-width: 320px; padding: 4px;
    border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 8px);
    background: var(--orca-popover); color: var(--orca-popover-foreground);
  }
  .menu .name { padding: 6px 8px 2px; font-weight: 600; overflow-wrap: anywhere; }
  .menu .info {
    padding: 2px 8px 6px; color: var(--orca-muted-foreground); font-size: 12px; overflow-wrap: anywhere;
  }
  .menu .info.danger { color: var(--orca-destructive); }
  .menu hr { margin: 4px 0; border: 0; border-top: 1px solid var(--orca-border); }
  .item {
    display: block; width: 100%; padding: 6px 8px; border: 0; text-align: left;
    border-radius: var(--orca-radius, 6px); background: transparent; cursor: pointer;
  }
  .item:hover:enabled { background: var(--orca-accent); color: var(--orca-accent-foreground); }
  .item:disabled { color: var(--orca-muted-foreground); cursor: default; }
  .menu .actions { display: flex; gap: 6px; padding: 6px 8px; }
  .btn {
    padding: 5px 12px; border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px);
    background: var(--orca-secondary); cursor: pointer;
  }
  .btn.primary { background: var(--orca-primary); color: var(--orca-primary-foreground); }
  .btn.danger { background: var(--orca-destructive); color: var(--orca-destructive-foreground); }
  .btn:disabled { opacity: 0.6; cursor: default; }
`
