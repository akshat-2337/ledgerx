// plotly.js-basic-dist-min ships no type declarations; the app only uses the surface typed in
// src/lib/analytics/plotly.ts.
declare module 'plotly.js-basic-dist-min' {
  const Plotly: unknown;
  export default Plotly;
}
