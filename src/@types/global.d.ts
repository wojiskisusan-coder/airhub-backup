declare module '*.css';
declare module '*.scss';

declare const __APP_BUILD_ID__: string;
declare const __IS_DEV_SERVER__: boolean;

declare namespace React {
  interface HTMLAttributes<T> {
    teactFastList?: boolean;
    teactExperimentControlled?: boolean;
    onFileHoverOpen?: (e: Event) => void;
    style?: string | CSSProperties;
  }

  interface SVGAttributes<T> {
    style?: string | CSSProperties;
  }

  interface LiHTMLAttributes<T> {
    type?: string;
  }

  interface Attributes {
    teactOrderKey?: number;
  }

  interface VideoHTMLAttributes<T> {
    srcObject?: MediaStream;
    defaultMuted?: boolean;
  }

  interface MouseEvent {
    offsetX: number;
    offsetY: number;
  }

  interface KeyboardEvent {
    isComposing: boolean;
  }
}

type AnyLiteral = Record<string, any>;
type AnyClass = new (...args: any[]) => any;
type AnyFunction = (...args: any[]) => any;
type AnyToVoidFunction = (...args: any[]) => void;
type BooleanToVoidFunction = (value: boolean) => void;
type NoneToVoidFunction = () => void;
type StringAutocomplete<T> = T | (string & {});

type Falsy = false | 0 | '' | null | undefined;
interface BooleanConstructor {
  new<T>(value: T | Falsy): value is T;
  <T>(value: T | Falsy): value is T;
  readonly prototype: Boolean;
}
