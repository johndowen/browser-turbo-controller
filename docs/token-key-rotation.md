# Rotating the connection-token key

Connection tokens (Spotify, Apple Music, intervals.icu) are encrypted by the app before they reach the database ([ADR 0013](adr/0013-a-cloud-database-holds-the-riders-data-and-riding-stays-offline-first.md)). The key lives only in the Vercel environment variable `TOKEN_KEYS`, never in the database, the repository or the build.

## Format

`TOKEN_KEYS` is a comma-separated list of `version:key`, where `key` is 32 random bytes in base64. Make one with `openssl rand -base64 32`.

```
1:<base64 key>,2:<base64 key>
```

The highest version encrypts new tokens. Every listed version can decrypt. Each stored token starts with the version that encrypted it (`v1.…`). Without `TOKEN_KEYS`, no token is stored and none is returned; riding is unaffected.

## Rotate

1. Add a new version to `TOKEN_KEYS`, keeping every old one: `1:<old>,2:<new>`. Redeploy.
2. A token is re-encrypted with the new version the next time its Rider's browser syncs (any app start or focus while signed in). A test shows tokens written with version 1 still decrypt under `1,2`.
3. Check what is left: `select split_part(value #>> '{}', '.', 1) as version, count(*) from rider_settings where key in ('intervals','spotifyTokens','appleMusicToken') and value is not null group by 1;`
4. When no `v1` remains (or you accept that those Riders connect again), remove version 1 from `TOKEN_KEYS` and redeploy.

Never replace the key value in place: every stored token would become unreadable and each Rider would have to reconnect.

If a key leaks, add a new version at once and drop the leaked one after step 3; a token that cannot be decrypted is treated as not connected.
