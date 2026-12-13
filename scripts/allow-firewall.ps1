# OdakKalkanı Yerel Ağ Telefon Kamerası Güvenlik Duvarı Kuralı (Yönetici olarak çalıştırın)
param(
  [int]$Port = 8443
)

$ruleName = "OdakKalkani LAN Telefon Kamerasi ($Port)"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue
if ($existing) {
  Write-Host "Kural zaten mevcut: $ruleName" -ForegroundColor Green
  exit 0
}

New-NetFirewallRule `
  -DisplayName $ruleName `
  -Direction Inbound `
  -Action Allow `
  -Protocol TCP `
  -LocalPort $Port `
  -Profile Private | Out-Null

Write-Host "Basarili! TCP $Port portu Private agda acildi." -ForegroundColor Green
