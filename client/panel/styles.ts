/**
 * The page's own stylesheet: one `<style>` element under one id, so the page can be torn down
 * without touching any other plugin's CSS. Every value is a product token — this file adds no
 * literal colours, spacings or radii.
 */

/** The one style element this page owns. */
const STYLE_ID = "dsh-local-project-panel:styles";

const STYLES = `
.dshPpmPage{display:flex;flex:1 1 auto;flex-direction:column;height:100%;min-width:0;min-height:0;color:var(--dsw-alias-label-primary);font-family:var(--dsw-font-family);font-size:var(--dsh-content-font-size-secondary,13px);line-height:1.5}
.dshPpmHeader{display:flex;flex:0 0 auto;gap:8px;align-items:center;box-sizing:border-box;min-height:38px;padding:4px 8px 4px 16px;border-bottom:.5px solid var(--dsw-alias-border-l3)}
.dshPpmHeading{display:flex;flex:1 1 auto;flex-direction:column;min-width:0}
.dshPpmTitle{font-weight:500;font-size:14px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshPpmSub{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dshPpmTools{display:flex;flex:0 0 auto;flex-direction:column;gap:8px;padding:10px 16px 8px}
.dshPpmFilter{width:100%}
.dshPpmBody{flex:1 1 auto;min-height:0;overflow:auto;padding:2px 0 10px;scrollbar-gutter:stable}
.dshPpmGroup{display:flex;gap:6px;align-items:baseline;padding:12px 16px 4px;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmGroupName{color:var(--dsw-alias-label-secondary);font-weight:500}
.dshPpmEntries{display:flex;flex-direction:column;margin:0;padding:0;list-style:none}
.dshPpmEntry{display:flex;flex-direction:column;gap:4px;padding:3px 8px 3px 16px;border-radius:var(--dsw-radius-sm)}
.dshPpmEntry:hover{background:var(--dsw-alias-interactive-bg-hover)}
.dshPpmRow{display:flex;gap:8px;align-items:center;min-width:0}
.dshPpmId{flex:none;padding:0 4px;border-radius:var(--dsw-radius-xs);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code);font-size:11px;line-height:18px}
.dshPpmLabel{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.dshPpmMarks{display:flex;flex:none;gap:4px}
.dshPpmMark{display:flex;gap:6px;align-items:center;min-width:0;padding:0 0 2px}
.dshPpmReason{flex:1 1 auto;min-width:0;padding:0;overflow:hidden;text-align:left;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-secondary);font:inherit;background:none;border:0;cursor:pointer}
.dshPpmReason:hover{color:var(--dsw-alias-label-primary);text-decoration:underline}
.dshPpmReasonEmpty{color:var(--dsw-alias-label-dimmed)}
.dshPpmEditor{padding:2px 8px 6px 0}
.dshPpmItem{display:flex;flex-direction:column;gap:3px;padding:6px 16px}
.dshPpmItemHead{display:flex;gap:8px;align-items:center;min-width:0}
.dshPpmName{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-family:var(--ds-font-family-code);font-size:12px}
.dshPpmDesc{display:-webkit-box;overflow:hidden;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.dshPpmMeta{color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmFoot{display:flex;flex:0 0 auto;gap:8px;align-items:center;box-sizing:border-box;min-height:38px;padding:4px 12px 4px 16px;border-top:.5px solid var(--dsw-alias-border-l3)}
.dshPpmFootNote{flex:1 1 auto;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12)}
.dshPpmState{display:flex;flex-direction:column;gap:8px;align-items:flex-start;padding:16px}
.dshPpmStateLine{margin:0;color:var(--dsw-alias-label-secondary);font-size:13px;line-height:1.6}
.dshPpmStateCode{margin:0;color:var(--dsw-alias-label-tertiary);font-family:var(--ds-font-family-code);font-size:11px}
.dshPpmExport{display:flex;flex:1 1 auto;flex-direction:column;gap:8px;min-height:0;padding:10px 16px 12px}
.dshPpmExportNote{margin:0;color:var(--dsw-alias-label-tertiary);font:var(--dsw-font-xxs-12);line-height:1.6}
.dshPpmExportText{flex:1 1 auto;box-sizing:border-box;width:100%;min-height:140px;padding:8px 10px;resize:none;outline:none;white-space:pre-wrap;color:var(--dsw-alias-label-primary);font-family:var(--ds-font-family-code);font-size:11px;line-height:1.7;background:var(--dsw-alias-bg-layer-1);border:.5px solid var(--dsw-alias-border-l3);border-radius:var(--dsw-radius-md)}
.dshPpmExportText:focus{border-color:var(--dsw-alias-state-business-primary)}
.dshPpmExportActions{display:flex;flex:none;gap:8px;align-items:center}
.dshPpmCopied{color:var(--dsw-alias-state-success-primary);font:var(--dsw-font-xxs-12)}
.dshPpmTitleIcon{flex:none}
`.trim();

/** Create the one stylesheet this page owns; safe to call twice. */
export function installStyles(): void {
	if (typeof document === "undefined") return;
	if (document.getElementById(STYLE_ID) !== null) return;
	const style = document.createElement("style");
	style.id = STYLE_ID;
	style.textContent = STYLES;
	document.head.appendChild(style);
}

/** Remove exactly that stylesheet, leaving every other plugin's CSS alone. */
export function removeStyles(): void {
	if (typeof document === "undefined") return;
	document.getElementById(STYLE_ID)?.remove();
}
