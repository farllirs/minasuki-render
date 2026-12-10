// Default UA stylesheet. Kept small but covers real-world documents.
export const UA_CSS = `
html, body, div, p, h1, h2, h3, h4, h5, h6, ul, ol, li, dl, dt, dd, blockquote, pre, table, figure, figcaption,
header, footer, section, article, aside, nav, main, address, fieldset, form, hr { display: block; }
head, script, style, title, meta, link, base, template { display: none; }
span, a, b, strong, i, em, u, s, small, big, sub, sup, code, kbd, samp, var, label, abbr, cite, q, mark, time, br, img, svg, input, button, select, textarea { display: inline; }
li { display: list-item; }
table { display: table; }
thead { display: table-header-group; }
tbody { display: table-row-group; }
tfoot { display: table-footer-group; }
tr { display: table-row; }
td, th { display: table-cell; }
caption { display: table-caption; }
colgroup { display: table-column-group; }
col { display: table-column; }

html { font-family: sans-serif; font-size: 16px; color: black; line-height: normal; }
body { margin: 8px; }
h1 { font-size: 2em; margin: 0.67em 0; font-weight: bold; }
h2 { font-size: 1.5em; margin: 0.83em 0; font-weight: bold; }
h3 { font-size: 1.17em; margin: 1em 0; font-weight: bold; }
h4 { font-size: 1em; margin: 1.33em 0; font-weight: bold; }
h5 { font-size: 0.83em; margin: 1.67em 0; font-weight: bold; }
h6 { font-size: 0.67em; margin: 2.33em 0; font-weight: bold; }
p { margin: 1em 0; }
blockquote { margin: 1em 40px; }
pre, code, kbd, samp { font-family: monospace; }
pre { margin: 1em 0; white-space: pre; }
ul, ol { margin: 1em 0; padding-left: 40px; }
ul { list-style-type: disc; }
ol { list-style-type: decimal; }
li { list-style-position: outside; }
dl { margin: 1em 0; }
dd { margin-left: 40px; }
b, strong, th { font-weight: bold; }
i, em, cite, var { font-style: italic; }
u { text-decoration: underline; }
s, strike, del { text-decoration: line-through; }
small { font-size: 0.83em; }
sub { font-size: 0.83em; vertical-align: sub; }
sup { font-size: 0.83em; vertical-align: super; }
a { color: #0000ee; text-decoration: underline; }
mark { background-color: yellow; color: black; }
hr { border: 0; border-top: 1px solid #999; margin: 0.5em 0; height: 0; }
img { max-width: 100%; }
table { border-collapse: separate; border-spacing: 2px; }
td, th { padding: 1px; vertical-align: middle; }
th { text-align: center; }
button, input, select, textarea { font-family: inherit; font-size: 13.3333px; }
button { padding: 1px 6px; border: 1px solid #767676; background-color: #efefef; }
input { padding: 1px 2px; border: 1px solid #767676; background-color: white; }
textarea { padding: 2px; border: 1px solid #767676; background-color: white; }
fieldset { margin: 0 2px; padding: 0.35em 0.75em 0.625em; border: 2px groove #c0c0c0; }
legend { padding: 0 2px; }
`;
