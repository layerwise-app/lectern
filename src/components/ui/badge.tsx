/** The same picture from this site: offline, or where layerwise.app is blocked. */
const useOwnCopy = (img: HTMLImageElement, own: string) => {
  if (!img.src.endsWith(own) || new URL(img.src).origin !== location.origin) img.src = own;
};

/** "Powered by Layerwise", for the footer of public pages. */
export function PoweredBy({ dark = false, className }: { dark?: boolean; className?: string }) {
  const own = dark ? '/powered-by-dark.png' : '/powered-by.png';
  return (
    <a href='https://layerwise.app' target='_blank' rel='noopener' className={className ?? 'inline-block'}>
      <img
        // The picture can fail before React listens for it.
        ref={(img) => {
          if (img?.currentSrc && img.complete && !img.naturalWidth) useOwnCopy(img, own);
        }}
        onError={(e) => useOwnCopy(e.currentTarget, own)}
        src={`https://layerwise.app${own}`}
        width={174}
        height={28}
        loading='lazy'
        alt='Powered by Layerwise'
        className='h-7 w-[174px] max-w-none'
      />
    </a>
  );
}
