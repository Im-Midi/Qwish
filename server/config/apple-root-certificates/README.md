# Apple Root Certificates

These public trust anchors are used by Apple's official
`@apple/app-store-server-library` package to verify StoreKit 2 signed
transactions.

Source: <https://www.apple.com/certificateauthority/>

| File | SHA-256 |
|---|---|
| `AppleRootCA-G2.cer` | `c2b9b042dd57830e7d117dac55ac8ae19407d38e41d88f3215bc3a890444a050` |
| `AppleRootCA-G3.cer` | `63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179` |

Both certificates expire on April 30, 2039. Re-download only from the Apple
PKI page and verify the fingerprints before replacing them.
