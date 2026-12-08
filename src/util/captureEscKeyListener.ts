import captureKeyboardListener from './captureKeyboardListeners';

type HandlerFunction = () => void;

export default function captureEscKeyListener(
  handler: HandlerFunction,
  targetDocument = document,
) {
  return captureKeyboardListener({ onEsc: handler }, targetDocument);
}
