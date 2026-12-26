# Starts n8n on Windows with Docker Desktop (free, self-hosted Community edition), keeps data in a volume,
# and opens a public tunnel URL so Vapi can reach the webhooks. Run in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\start-n8n.ps1
docker volume create n8n_data | Out-Null
docker rm -f n8n 2>$null | Out-Null
docker run -d --name n8n --restart unless-stopped -p 5678:5678 `
  -e GENERIC_TIMEZONE=Asia/Kolkata -e TZ=Asia/Kolkata `
  -v n8n_data:/home/node/.n8n docker.n8n.io/n8nio/n8n start --tunnel
Write-Host "n8n is starting. Open http://localhost:5678 ; the public tunnel URL appears in: docker logs n8n"
