export function preventMessageInputBlurWithBubbling(e: React.MouseEvent<HTMLElement>) {
  if (
    document.activeElement?.getAttribute('contenteditable') === 'true' &&
    !(e.target instanceof HTMLInputElement) &&
    !(e.target instanceof HTMLTextAreaElement)
  ) {
    e.preventDefault();
  }
}
