const STRINGS: Record<string, string> = {
  Close: 'Close',
  Cancel: 'Cancel',
  Confirm: 'Confirm',
  Back: 'Back',
  Search: 'Search',
  Settings: 'Settings',
  Contacts: 'Contacts',
  Calls: 'Calls',
  SavedMessages: 'Saved Messages',
  DarkMode: 'Night Mode',
  Animations: 'Animations',
  InstallApp: 'Install App',
  Send: 'Send',
  Reply: 'Reply',
  Copy: 'Copy',
  Delete: 'Delete',
  Edit: 'Edit',
  Mute: 'Mute',
  More: 'More',
  Online: 'online',
  Offline: 'offline',
  Typing: 'typing…',
  RecordingVoice: 'recording voice…',
  Loading: 'Loading…',
  MoreMenu: 'More actions',
  AriaMenuOpen: 'Open menu',
};

export type LangFn = ((key: string, values?: Record<string, string | number>) => string) & {
  isRtl?: boolean;
};

const translate: LangFn = ((key: string, values?: Record<string, string | number>) => {
  let result = STRINGS[key] || key;
  if (values) {
    Object.entries(values).forEach(([k, v]) => {
      result = result.replace(`{${k}}`, String(v));
    });
  }
  return result;
}) as LangFn;

translate.isRtl = false;

export function getTranslationFn(): LangFn {
  return translate;
}

export function addLocalizationCallback(_cb: NoneToVoidFunction): NoneToVoidFunction {
  return () => {};
}
