Write-Host "Testing USIS CRM API..."

# Get auth token
$authBody = @{
    username = "admin"
    password = "admin123"
} | ConvertTo-Json

Write-Host "`n🔐 Getting auth token..."
try {
    $authResponse = Invoke-RestMethod -Uri "http://localhost:3001/api/auth/login" -Method Post -Body $authBody -ContentType "application/json"
    $token = $authResponse.data.token
    Write-Host "✅ Got token: $($token.Substring(0,20))..."
    
    # Test different filters
    $testCases = @(
        @{ filter = ""; description = "All leads (no filter)" },
        @{ filter = "?will_bid=yes"; description = "Will bid YES" },
        @{ filter = "?will_bid=no"; description = "Will bid NO" },
        @{ filter = "?will_bid=maybe"; description = "Will bid MAYBE" }
    )
    
    foreach ($test in $testCases) {
        Write-Host "`n📊 Testing: $($test.description)"
        $uri = "http://localhost:3001/api/projects/leads$($test.filter)"
        
        try {
            $response = Invoke-RestMethod -Uri $uri -Method Get -Headers @{ "Authorization" = "Bearer $token" }
            Write-Host "   ✅ Found $($response.data.Count) projects"
            if ($response.data.Count -gt 0) {
                $sample = $response.data[0]
                Write-Host "   📋 Sample submission_state: $($sample.submissionState)"
                Write-Host "   📋 Sample willBid: $($sample.willBid)"
            }
        } catch {
            Write-Host "   ❌ Error: $($_.Exception.Message)"
        }
    }
} catch {
    Write-Host "❌ Auth failed: $($_.Exception.Message)"
}
