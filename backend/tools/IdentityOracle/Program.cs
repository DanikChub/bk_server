using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.Options;

var password = "Совместимость-test-123";
var user = new object();
var modern = new PasswordHasher<object>();
if (args.Length > 0 && args[0] == "verify")
{
    var hash = Console.ReadLine() ?? "";
    var result = modern.VerifyHashedPassword(user, hash, password);
    if (result == PasswordVerificationResult.Failed) Environment.Exit(1);
    Console.WriteLine("PASS: .NET Identity verifies the TypeScript password hash.");
}
else
{
    var old = new PasswordHasher<object>(Options.Create(new PasswordHasherOptions { CompatibilityMode = PasswordHasherCompatibilityMode.IdentityV2 }));
    Console.WriteLine(JsonSerializer.Serialize(new {
        password,
        v2 = old.HashPassword(user, password),
        v3 = modern.HashPassword(user, password)
    }));
}
