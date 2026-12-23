interface ImportMetaEnv {
  readonly KEIKO_VERSION: string
  readonly KEIKO_BUILD: import('@keiko/tokens').Build
  readonly KEIKO_COMPATIBILITY: { server: string; app: string }
}
