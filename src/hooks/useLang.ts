import {
  getTranslationFn,
  type LangFn,
} from '../util/localization';

export default function useLang(): LangFn {
  return getTranslationFn();
}
