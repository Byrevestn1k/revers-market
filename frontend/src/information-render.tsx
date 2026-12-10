import type { ReactNode } from 'react';
export type InformationInline = { text: string; bold?: boolean; italic?: boolean; href?: string };
export type InformationBlock = { type: 'paragraph' | 'heading'; text: InformationInline[]; level?: number; id?: string } | { type: 'list'; ordered: boolean; items: InformationInline[][] } | { type: 'table'; rows: InformationInline[][][] } | { type: 'image'; src: string; alt: string };
export type PublishedInformationPage = { id: string; number: number; title: string; content: InformationBlock[]; seoTitle: string; seoDescription: string; publishedAt: string; effectiveAt: string; legal: boolean; requireAcceptance: boolean };
const safeUrl = (value: string) => /^(?!\/\/)(?:\/(?!\\)[^\s]*|https:\/\/[^\s]+)$/i.test(value) && !/[\u0000-\u0020\u007f\\]/.test(value);
function Inlines({ values }: { values: InformationInline[] }) {
  return <>{values.map((item, index) => {
    let child: ReactNode = item.text;
    if (item.bold) child = <strong>{child}</strong>;
    if (item.italic) child = <em>{child}</em>;
    if (item.href && safeUrl(item.href)) child = <a href={item.href}>{child}</a>;
    return <span key={index}>{child}</span>;
  })}</>;
}
export function InformationContent({ blocks }: { blocks: InformationBlock[] }) {
  return <>{blocks.map((block, index) => {
    if (block.type === 'paragraph') return <p key={index}><Inlines values={block.text} /></p>;
    if (block.type === 'heading') return block.level === 3 ? <h3 id={block.id} key={index}><Inlines values={block.text} /></h3> : block.level === 4 ? <h4 id={block.id} key={index}><Inlines values={block.text} /></h4> : <h2 id={block.id} key={index}><Inlines values={block.text} /></h2>;
    if (block.type === 'list') { const children = block.items.map((item, i) => <li key={i}><Inlines values={item} /></li>); return block.ordered ? <ol key={index}>{children}</ol> : <ul key={index}>{children}</ul>; }
    if (block.type === 'table') return <table key={index}><tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}><Inlines values={cell} /></td>)}</tr>)}</tbody></table>;
    if (block.type === 'image' && safeUrl(block.src)) return <img key={index} src={block.src} alt={block.alt} loading="lazy" />;
    return null;
  })}</>;
}
