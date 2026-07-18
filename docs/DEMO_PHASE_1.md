# Demo Phase 1

The Phase 1 preview is a dedicated static build of the existing Homestead OS application:

```sh
npm run build:demo
```

The normal production build remains `npm run build`. Demo mode is selected only by
`.env.demo` and the typed authority in `src/demo/appMode.ts`.

## Safety boundary

- Demo records are synthetic and live inside the single native
  `homestead.demo.preview.v1.dataset` browser key.
- Existing repositories continue to use their normal storage contracts through the
  demo storage adapter. The demo does not create a second application.
- Browser network transports are blocked at runtime, and the generated demo HTML has
  a `connect-src 'none'` Content Security Policy.
- Production APIs, SQLite, sync, backup, providers, licensing, updates,
  communications, payments, and equipment controls are outside this build.
- Incompatible demo data is preserved and blocks startup until the tester exports or
  explicitly resets it.
- Export is a privacy-filtered troubleshooting/preservation artifact, not a supported
  conversion package.

## Versioned contracts

`demoRegistry.ts` is the authority for build, schema, seed, disclosure, route,
capability, restriction, feedback-target, and conversion metadata. Increasing the
disclosure version requires acknowledgement again. Schema changes require an explicit
migration; seed changes never overwrite an existing compatible tester dataset.

The runtime-context provider returns allowlisted environment and selected-target
metadata for issue #111. It never reads form values, cookies, arbitrary browser
storage, environment variables, production records, or credentials.

## Demo Parity Check

For every demo-affecting production change, update the capability registry and record:

1. production route, component, repository, and schema affected;
2. demo state and synthetic fixtures;
3. schema/seed version and migration impact;
4. stable page, feedback-target, entity, tab, modal, and workflow identifiers;
5. unavailable integration and network-isolation behavior;
6. reset, export, and conversion impact;
7. representative desktop and mobile test evidence;
8. disclosure wording/version and acknowledgement impact;
9. access-session impact (Phase 1 remains `not-configured` with tester alias `LOCAL`;
   issue #110 owns real tester access).

No Demo Parity Check may weaken the persistent warning, reset confirmation,
export-before-reset path, or the future access controls owned by #110.
