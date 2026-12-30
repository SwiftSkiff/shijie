// Small, local SVG decorations. They stay crisp when a desk tile is resized.
const deskMark=`<svg viewBox="0 0 44 44" class="deskMark" aria-hidden="true">
  <path fill="#224d4a" d="m2 31 12-18 4 6L27 6l15 25-15-13-7 8-6-4z"/>
  <path fill="#518379" d="m2 35 12-10 6 4 7-7 15 13-15-6-7 7-6-5z"/>
  <path fill="#be995c" d="M11 1c1 5 2 6 7 7-5 1-6 2-7 7-1-5-2-6-7-7 5-1 6-2 7-7Z"/>
</svg>`;
const guideStar=`<svg viewBox="0 0 36 28" class="guideStar" aria-hidden="true">
  <path fill="currentColor" d="M13 2c1.3 8.4 3.3 10.4 11 12-7.7 1.6-9.7 3.6-11 12C11.7 17.6 9.7 15.6 2 14 9.7 12.4 11.7 10.4 13 2ZM28 0l1.2 4.7L34 6l-4.8 1.3L28 12l-1.2-4.7L22 6l4.8-1.3Z"/>
</svg>`;
const geoMark=`<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7">
  <path d="M12 1.5 22.5 12 12 22.5 1.5 12Z"/><path d="m7.5 12 4.5-4.5 4.5 4.5-4.5 4.5Z" fill="currentColor"/><path d="M12 2v6m0 8v6"/>
</svg>`;
const toolDrawings={
  errors:`<g transform="rotate(11 50 50)">
    <path d="M28 24h38a3 3 0 0 1 3 3v49H28a5 5 0 0 1-5-5V29a5 5 0 0 1 5-5Z" fill="var(--wash)"/>
    <path d="M23 71q0-5 6-5h40M31 24v42m-4 5h42" />
    <path d="M42 34h16m-16 6h10M38 67v14l5-4 5 4V67" fill="white"/>
    <path d="M55 59q-1-17 10-26l-1 6q5-15 16-22-1 21-7 25l-7 3 6-1q-4 10-17 15Z" fill="white"/>
    <path d="M49 67 75 27"/></g>`,
  words:`<path d="M18 34Q35 30 50 40q15-10 32-6v40q-16-4-32 6-16-10-32-6Z" fill="var(--wash)"/>
    <path d="M23 28q15 0 27 10 12-10 27-10v40q-14 0-27 9-13-9-27-9Z" fill="white"/>
    <path d="M50 38v39M29 43q7 0 14 5m-14 2q7 0 14 5m-14 2q6 0 10 3m18-12q7-5 14-5m-14 12q7-5 14-5m-14 12 8-4"/>
    <path d="M62 32v12l4-5 4 2V29" fill="var(--wash)"/>
    <path d="M42 25q7-1 8-9 1 8 8 9-7 1-8 9-1-8-8-9Z" fill="currentColor" stroke="none"/>`,
  library:`<g transform="rotate(-11 50 50)">
    <path d="M36 24h39l-5 46H32Z" fill="white"/>
    <path d="M30 29h39l-5 46H27Z" fill="var(--wash)"/>
    <path d="M24 35h40l-4 45H20Z" fill="white"/>
    <path d="M31 43h24M30 49h14m-15 7h11m-12 7h9M27 73q12-12 26-4"/>
    <path d="m43 71 5-12 26-28 7 6-26 29Z" fill="var(--wash)"/>
    <path d="m44 70 8-8m-4-3 7 7m13-28 7 6M52 62l20-21m4-8 4-5 3 3-4 4"/></g>`,
  map:`<g fill="var(--wash)"><path d="M29 34h20l23 27-42 8 36-39" fill="none"/>
    <circle cx="29" cy="34" r="7"/><circle cx="66" cy="30" r="7"/><circle cx="72" cy="61" r="6"/><circle cx="30" cy="69" r="6"/>
    <path d="M50 38 60 49 50 60 40 49Z"/></g>`
};
function toolHeading(kind){
  const title=modules[kind][0];
  return studyBtn(kind,`<span>${title}${icons('arrow-up-right',15)}</span>
    <svg aria-hidden="true" viewBox="0 0 100 100" class="toolDrawing" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="1.5">
      <g stroke-width=".8" opacity=".54"><circle cx="50" cy="50" r="39" stroke-dasharray="1 4"/>
      <path d="M11 47a39 39 0 0 1 33-36M89 53a39 39 0 0 1-33 36"/></g>
      ${toolDrawings[kind]}
      <path d="M17 18q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8ZM83 66l1.6 5.4L90 73l-5.4 1.6L83 80l-1.6-5.4L76 73l5.4-1.6ZM65 8l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" fill="#bd9756" stroke="none"/>
    </svg>`,'toolTitle');
}
