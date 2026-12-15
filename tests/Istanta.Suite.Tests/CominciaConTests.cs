using Istanta.Models;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>TASK-4af966a1: l'operatore "Comincia con" delle regole delle etichette.</summary>
public class CominciaConTests
{
    [Theory]
    [InlineData("LOC_X", "loc", true)]
    [InlineData("BLOCCO", "loc", false)]
    [InlineData("LO", "loc", false)]
    [InlineData(null, "loc", false)]
    [InlineData("LOC", "", false)]
    [InlineData("LOC", null, false)]
    public void Comincia_con(string? valore, string? atteso, bool vera)
    {
        Assert.Equal(vera, CominciaCon.Vera(valore, atteso));
    }
}
