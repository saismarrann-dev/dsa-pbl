import { AnimatePresence, motion } from 'motion/react';

const itemSpring = { type: 'spring', stiffness: 400, damping: 28 };

export default function CollectionView({ kind, structures }) {
  if (kind === 'hash') return <div className="bucket-grid">
    {structures.hash.map((chain, index) => <div key={index} className="bucket">
      <span>Bucket {index}</span><div><AnimatePresence mode="popLayout">{chain.map(pid =>
        <motion.code key={pid} layout initial={{ opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.7 }} transition={itemSpring}>P{pid}</motion.code>)}</AnimatePresence>
        {!chain.length && <small>Empty</small>}</div>
    </div>)}
  </div>;

  const items = kind === 'circular' ? structures.circular.items : structures[kind];
  if (!items.length) return <p className="empty tall-empty">This structure is empty.</p>;
  return <div className="collection">
    {kind === 'circular' && <p>Front slot {structures.circular.front} · capacity {structures.circular.capacity}</p>}
    <ol><AnimatePresence mode="popLayout">{items.map((item, i) => <motion.li key={item.pid ?? item} layout
      initial={{ opacity: 0, scale: 0.85, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.85, y: -6 }} transition={itemSpring}>
      <small>{kind === 'circular' ? `Slot ${item.slot}` : kind === 'heap' || kind === 'future' ? `Index ${i}` : i === 0 ? 'Front' : `Position ${i + 1}`}</small>
      <strong>P{item.pid ?? item}</strong>
      {item.key !== undefined && <code>{item.type ? `${item.type} at ${item.key}` : `key ${item.key}`}</code>}
      {kind === 'heap' && i > 0 && <small>Parent {Math.floor((i - 1) / 2)}</small>}
    </motion.li>)}</AnimatePresence></ol>
  </div>;
}
