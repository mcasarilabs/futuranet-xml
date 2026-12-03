# Manual homologation checklist (SEFAZ tpAmb=2)

Run by a human, once per release candidate, with a real ICP-Brasil A1 certificate of a company that will use the product.
Automated tests never call SEFAZ (CLAUDE.md §4.11); this checklist is the only contact with the real service before production.
Record date, operator, CNPJ (masked) and results in the release ticket. **Never paste the PFX, its password or `APP_ENCRYPTION_KEY` anywhere.**

## 0. Safety rules for this run
- [ ] Use only **Homologação (tpAmb=2)**. No company in this database has environment Produção.
- [ ] Only one worker process runs (`docker compose ps` shows a single `worker`).
- [ ] Never restart the worker or trigger manual lookups while a CNPJ shows `Bloqueado (656)` — any request during the block restarts SEFAZ's timer.

## 1. Environment
- [ ] `XML_STORAGE_DIR` and `ICP_BRASIL_CA_PATH` must resolve against the repo root: from the repo root, `ls "$(grep ^ICP_BRASIL_CA_PATH .env | cut -d= -f2)"` finds the bundle and the storage directory exists and is writable by the `app` and `worker` processes (check inside the containers too: `docker compose exec worker ls -l /app/server/certs/icp-brasil/ca-bundle.pem`). Expected: both paths exist; no "file not found" in the worker log at startup.
- [ ] `APP_ENCRYPTION_KEY` is set (32 random bytes, base64) and stored in the team's secret manager.
- [ ] `LOCK_MINUTES=65`, `WINDOW_MINUTES=65`, `POINT_QUOTA_PER_HOUR=18`, `RECOVERY_QUOTA_PER_HOUR=15` (or stricter). Expected: app starts; a relaxed value (e.g. `LOCK_MINUTES=30`) makes startup fail — try it once, then restore.
- [ ] VM/host clock is NTP-synchronized (`timedatectl` shows `System clock synchronized: yes`).

## 2. ICP-Brasil CA bundle → `server/certs/icp-brasil/ca-bundle.pem`
- [ ] Download the single compressed file of ICP-Brasil CA certificates from the ITI repository ("Certificados das ACs da ICP-Brasil – arquivo único compactado", `ACcompactado.zip`) and the SHA-512 hash file published next to it.
- [ ] Verify the hash: `sha512sum ACcompactado.zip` equals the published value. Expected: identical. If not, stop.
- [ ] Unzip into an empty temporary directory and convert every certificate to PEM, concatenated: `for f in *.crt *.cer; do openssl x509 -in "$f" -inform DER -outform PEM 2>/dev/null || openssl x509 -in "$f" -outform PEM; done > ca-bundle.pem`.
- [ ] Count certificates: `grep -c 'BEGIN CERTIFICATE' ca-bundle.pem`. Expected: same number as files in the archive; record it.
- [ ] Confirm the root is present: `openssl crl2pkcs7 -nocrl -certfile ca-bundle.pem | openssl pkcs7 -print_certs -noout | grep -i 'Autoridade Certificadora Raiz Brasileira'`. Expected: at least one match (v5 or later).
- [ ] Validate the SEFAZ server chain with the bundle: `openssl s_client -connect hom1.nfe.fazenda.gov.br:443 -servername hom1.nfe.fazenda.gov.br -CAfile ca-bundle.pem </dev/null 2>/dev/null | grep 'Verify return code'`. Expected: `Verify return code: 0 (ok)`.
- [ ] Copy to `server/certs/icp-brasil/ca-bundle.pem`, commit it (public certificates only) with the archive date in the commit message.

## 3. SEFAZ endpoint URLs in `.env`
- [ ] Open the NF-e portal "Relação de Serviços Web" and locate the **Ambiente Nacional (AN)** entries for `NFeDistribuicaoDFe` and `RecepcaoEvento` (version 4.00), production and homologation.
- [ ] Compare with `SEFAZ_DIST_URL_PROD`, `SEFAZ_DIST_URL_HOM`, `SEFAZ_EVENT_URL_PROD`, `SEFAZ_EVENT_URL_HOM` in `.env`. Expected: identical (scheme, host, path). Any difference: fix `.env` **and** `.env.example`, and report it so the design §6.3 defaults are corrected.

## 4. Company and certificate setup (UI)
- [ ] Log in, open **Certificados**, upload the `.pfx`/`.p12` with its password ("Enviar certificado"). Expected: toast "Certificado enviado."; row shows the holder, `CNPJ base`, validity and a "Vence em N dias" badge consistent with the certificate.
- [ ] Upload once with a wrong password. Expected: pt-BR error, nothing stored.
- [ ] Check logs contain no secret: `docker compose logs app worker | grep -Ei 'passphrase|password|BEGIN (RSA |ENCRYPTED )?PRIVATE'`. Expected: no output.
- [ ] Open **Empresas**, type the CNPJ, click "Buscar dados na Receita". Expected: registry fields filled read-only.
- [ ] Select Ambiente **Homologação**, the certificate, and "Último NSU já recebido" = `0` (fresh homologation history). Save. Expected: "Empresa cadastrada."; the CNPJ appears in the sidebar CNPJ selector.

## 5. First distNSU in tpAmb=2
- [ ] Start the worker. Open **Log SEFAZ** filtered to the CNPJ. Expected: exactly one `Distribuição (distNSU)` row, origin "Agendador", NSU `000000000000000`.
- [ ] Inspect its cStat. Expected: `137` (no documents; also activates NSU generation for a new interested party) or `138` (documents). Record cStat, xMotivo, ultNSU, maxNSU and latency.
- [ ] If `138` with `ultNSU < maxNSU`: further distNSU rows follow immediately, each with the previous `ultNSU`, never two at the same time. Expected: they stop with `ultNSU == maxNSU` or `137`.

## 6. 137 → 65-minute window
- [ ] After the `137` (or `ultNSU == maxNSU`), the Painel row and the drawer show "Aguardando janela de 1h • mm:ss" with "Próxima consulta" ≈ response time + 65 min.
- [ ] Note the time; check **Log SEFAZ** at +30 min and +60 min. Expected: **no** new `Distribuição (distNSU)` row for this CNPJ.
- [ ] At ≈ +65 min (first worker tick after the window). Expected: exactly one new distNSU row, sending the stored `ultNSU`.

## 7. Ciência da Operação on a test note
- [ ] Obtain an NF-e **issued in homologation** with this CNPJ as recipient (e.g. issued by a partner or by our own emission test tool; xNome "NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL").
- [ ] Turn on **Configurações → "Ciência manual"** before it arrives, wait for the summary (`Resumo NF-e`) in the **Explorador de XML**. Expected: status "Aguardando ciência"; no `Ciência da Operação` row in Log SEFAZ yet.
- [ ] Click "Dar ciência". Expected: toast "Ciência solicitada…"; within one worker tick a `Ciência da Operação` row with cStat `135` (or `573` duplicate) and status "Ciência registrada"; the signed event XML is stored.
- [ ] After the next allowed distNSU, the full XML (`NF-e completa`) appears for the same key and "Baixar XML" downloads a `procNFe`.
- [ ] Turn "Ciência manual" off again (default) and record it.

## 8. No request during a lock (simulated, never provoked at SEFAZ)
Do **not** try to obtain a real `656`. Simulate the lock in the database of this homologation install:
- [ ] `UPDATE xm_sync_state SET status = 'LOCKED_656', locked_until = now() + interval '65 minutes' WHERE company_id = '<id>';`
- [ ] UI: Painel row and drawer show "Bloqueado (656) • mm:ss" counting down; sidebar "Log SEFAZ" dot is red; **Consulta por chave** shows "Consultas bloqueadas pela SEFAZ. Nova consulta em mm:ss." and "Consultar" is disabled.
- [ ] Try the API directly (`POST /api/xml-manager/companies/<id>/lookups/access-key`). Expected: `409 COMPANY_LOCKED` with a pt-BR message.
- [ ] If a ciência is pending, it stays `Pendente`.
- [ ] For the whole 65 minutes, **Log SEFAZ** for the CNPJ shows **no new row of any type** (distNSU, consNSU, consChNFe, ciência). Also confirm in SQL: `SELECT count(*) FROM xm_sefaz_requests WHERE company_id = '<id>' AND started_at > '<lock start>';` Expected: `0` until `locked_until`.
- [ ] After expiry: status returns to "Ativo" (or "Recuperando lacunas" if queue items exist) and normal cadence resumes.

## 9. Quota display
- [ ] Do one manual "Consultar" with a valid homologation key. Expected: a `Consulta por chave (consChNFe)` row, and "Consultas pontuais na última hora: 1 / 18".

## 10. Sign-off
- [ ] All boxes checked; deviations recorded in the release ticket with Log SEFAZ screenshots (no secrets).
- [ ] If any real `656`, unknown cStat or URL mismatch occurred, a design/plan correction issue is opened before production.
