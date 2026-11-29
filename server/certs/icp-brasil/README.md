# ICP-Brasil CA bundle

SEFAZ endpoints use certificates issued under ICP-Brasil, which are not in Node's default trust store.
Place the PEM bundle of ICP-Brasil root + intermediate CAs here as `ca-bundle.pem`
(path configured by `ICP_BRASIL_CA_PATH`). Obtaining and validating the bundle is a task in
`docs/plans/xml-manager-plan.md` (Milestone 1). Never disable TLS verification.
