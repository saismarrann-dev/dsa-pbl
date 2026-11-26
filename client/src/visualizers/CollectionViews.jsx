export default function CollectionView({ kind, structures }) {
  if (kind === 'hash') return <div className="bucket-grid">
    {structures.hash.map((chain, index) => <div key={index} className="bucket">
      <span>Bucket {index}</span><div>{chain.map(pid => <code key={pid}>P{pid}</code>)}{!chain.length && <small>Empty</small>}</div>
    </div>)}
  </div>;

  const items = kind === 'circular' ? structures.circular.items : structures[kind];
  if (!items.length) return <p className="empty tall-empty">This structure is empty.</p>;
  return <div className="collection">
    {kind === 'circular' && <p>Front slot {structures.circular.front} · capacity {structures.circular.capacity}</p>}
    <ol>{items.map((item, i) => <li key={item.pid ?? item}>
      <small>{kind === 'circular' ? `Slot ${item.slot}` : kind === 'heap' || kind === 'future' ? `Index ${i}` : i === 0 ? 'Front' : `Position ${i + 1}`}</small>
      <strong>P{item.pid ?? item}</strong>
      {item.key !== undefined && <code>{item.type ? `${item.type} at ${item.key}` : `key ${item.key}`}</code>}
      {kind === 'heap' && i > 0 && <small>Parent {Math.floor((i - 1) / 2)}</small>}
    </li>)}</ol>
  </div>;
}
