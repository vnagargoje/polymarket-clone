param (
    [Parameter(Mandatory=$true)]
    [string]$Endpoint,
    [string]$Method = "GET",
    [hashtable]$Body = $null,
    [string]$Token = $null
)

$GiteaUrl = "https://git.bopconsultancy.com/api/v1"
$Headers = @{
    "Content-Type" = "application/json"
}

if ($Token) {
    $Headers.Add("Authorization", "token $Token")
}

$Params = @{
    Uri = "$GiteaUrl/$Endpoint"
    Headers = $Headers
    Method = $Method
}

if ($Body) {
    $Params.Add("Body", ($Body | ConvertTo-Json))
}

try {
    $Response = Invoke-RestMethod @Params
    return $Response
} catch {
    Write-Error "Gitea API Error: $($_.Exception.Message)"
    if ($_.Exception.Response) {
        $StreamReader = New-Object System.IO.StreamReader($_.Exception.Response.GetResponseStream())
        $ErrorContent = $StreamReader.ReadToEnd()
        Write-Error "Details: $ErrorContent"
    }
    return $null
}
