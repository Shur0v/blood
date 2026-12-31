# BloodNet build retention

This directory contains the BloodNet-only version of the shared VPS cleanup job.
It runs separately from the website. A Git push does not install or enable it.
On a host where the shared `site-storage.timer` already covers BloodNet, use the
existing job and leave this second timer disabled.

## Scope

- The script keeps the newest complete rollback older than the live build. After
  24 hours it can remove that rollback's webpack and Turbopack caches and older
  generated `previous.next` or `previous-next` builds under
  `/var/backups/bloodnet/<release>/`.
- It considers `.next` and `node_modules` inside `/var/www/.bloodnet-stage-*`
  after both the staging directory and the target are at least 48 hours old.
- It leaves backup containers, database dumps, uploads, settings, the live build
  and published static asset archives in place. Add a `.keep` file to a rollback
  or staging directory to pin it.
- It checks service health and the deployment lock used by `deploy/deploy.sh`.
  A failed probe, changed live build or deployment in progress stops cleanup.
  Review skipped entries when the build layout changes.

## Test and preview

Use Linux with Python 3.11 or newer. The tests create temporary fixtures. For
the live preview, first confirm that the service names, directories, local health
endpoint and lock path in `retention.py` match the host. Run these commands from
the repository root. The preview does not delete files.

```sh
python3 -I -B deploy/storage/test_retention.py
sudo python3 -I -B deploy/storage/retention.py
```

## Optional installation on a dedicated BloodNet host

Use a reviewed, root-owned copy of the script. The timer runs at 04:17 UTC daily.
Enabling a persistent timer may also trigger a missed run. Inspect the preview
before enabling it.

```sh
sudo install -d -m 0755 /usr/local/lib/bloodnet-storage
sudo install -m 0755 deploy/storage/retention.py /usr/local/lib/bloodnet-storage/
sudo install -m 0644 deploy/storage/bloodnet-storage.service deploy/storage/bloodnet-storage.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now bloodnet-storage.timer
systemctl list-timers bloodnet-storage.timer
```

The service invokes `--apply`. It logs disk usage to the journal with a warning
at 80% and a critical message at 90%. External notifications require a separate
alerting service. Inspect recent runs with the following commands.

```sh
sudo journalctl -u bloodnet-storage.service -n 50
sudo journalctl -t bloodnet-storage -n 20
```

To disable future runs, use `sudo systemctl disable --now bloodnet-storage.timer`.
