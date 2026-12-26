/** "Powered by Layerwise", for the footer of public pages. */
export function PoweredBy({ dark = false, className }: { dark?: boolean; className?: string }) {
  return (
    <a href='https://layerwise.app' target='_blank' rel='noopener' className={className ?? 'inline-block'}>
      <img src={dark ? 'https://layerwise.app/powered-by-dark.png' : 'https://layerwise.app/powered-by.png'} width={174} height={28} loading='lazy' alt='Powered by Layerwise' className='h-7 w-[174px] max-w-none' />
    </a>
  );
}
