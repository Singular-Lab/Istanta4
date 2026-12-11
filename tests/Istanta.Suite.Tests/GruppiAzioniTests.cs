using System.IO;
using System.Linq;
using System.Text.Json;
using IstantaLib;
using Newtonsoft.Json;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-1297: i gruppi della tendina delle azioni sul box della scheda ref (gruppiAzioni nel plugin di
/// agenzia, Gruppo, VoceNelGruppo ed EsclusaDaCorreggo nelle azioni). Solo Coop li dichiara: gli altri
/// clienti restano senza, e un salvataggio dalla pagina Agenzia Plugin non deve ne' perderli ne'
/// aggiungerli a chi non li ha.
/// </summary>
public class GruppiAzioniTests
{
    private static string Json(string cliente) =>
        File.ReadAllText(DllAgenziaLibTests.TrovaFile("Istanta/wwwroot/external_source/" + cliente + "/SourceCustomPlugin.json")).TrimStart('﻿');

    private static AgenziaCustomPlugin Agenzia(string cliente) =>
        JsonConvert.DeserializeObject<AgenziaCustomPlugin>(Json(cliente))!;

    [Fact]
    public void Coop_dichiara_il_gruppo_dell_info_pack_in_alto_e_quello_delle_meccaniche()
    {
        var gruppi = Agenzia("Coopfi").gruppiAzioni;

        Assert.NotNull(gruppi);
        Assert.Equal(new[] { "infopack", "meccanica" }, gruppi!.Select(g => g.Nome));

        var infoPack = gruppi[0];
        Assert.True(infoPack.InAlto);
        Assert.Equal("Cambia prezzo info pack", infoPack.Titolo);
        Assert.Equal("Aggiungi prezzo info pack", infoPack.TitoloAlternativo);
        Assert.Equal("prezzo_info_pack", infoPack.CampoSpunta);
        var regola = Assert.Single(Assert.Single(infoPack.CondizioneTitolo).Regole);
        Assert.True(regola.isBox);
        Assert.Equal("prezzo_info_pack", regola.Campo);
        Assert.Equal(OperatoreCondizione.Exist, regola.Operatore);

        var meccanica = gruppi[1];
        Assert.False(meccanica.InAlto);
        Assert.Equal("Cambia in meccanica", meccanica.Titolo);
        Assert.Empty(meccanica.CondizioneTitolo);
    }

    [Fact]
    public void Le_diciture_pronte_dell_info_pack_sono_azioni_con_il_valore_fisso_fuori_da_Correggo()
    {
        var azioni = Agenzia("Coopfi").cambiStrutturali;

        var diciture = azioni.Where(a => a.Id >= 28 && a.Id <= 31).ToList();
        //"al pz." con il punto, come scrivono i timbri di Correggo (correzioniCorreggo.timbri).
        Assert.Equal(new[] { "a conf.", "cad.", "al kg", "al pz." }, diciture.Select(a => a.VoceNelGruppo));
        Assert.All(diciture, a =>
        {
            Assert.Equal("infopack", a.Gruppo);
            Assert.True(a.EsclusaDaCorreggo);
            var istruzione = Assert.Single(a.Istruzioni);
            Assert.Equal("force_infopack", istruzione.Field);
            Assert.Equal(a.VoceNelGruppo, istruzione.Valore);
        });

        //Gli Id restano unici: le regole dei timbri di Correggo trovano l'azione per Id.
        Assert.Equal(azioni.Count, azioni.Select(a => a.Id).Distinct().Count());
    }

    [Fact]
    public void Le_azioni_che_c_erano_tengono_titolo_e_Id_e_restano_in_Correggo()
    {
        var azioni = Agenzia("Coopfi").cambiStrutturali.ToDictionary(a => a.Id);

        Assert.Equal("Cambia prezzo info pack", azioni[3].Titolo);
        Assert.Equal("Togli dicitura info pack", azioni[17].Titolo);
        Assert.Equal("Aggiungi dicitura info pack", azioni[18].Titolo);
        Assert.Equal("Cambia meccanica in SpendiPunti", azioni[11].Titolo);
        Assert.Equal("Forza meccanica LINEA", azioni[14].Titolo);

        Assert.Equal("ins. manuale", azioni[3].VoceNelGruppo);
        Assert.Equal("ins. manuale", azioni[18].VoceNelGruppo);
        Assert.Equal("elimina info pack", azioni[17].VoceNelGruppo);
        Assert.Equal("meccanica", azioni[14].Gruppo);
        Assert.Equal("meccanica", azioni[16].Gruppo);

        Assert.All(azioni.Values.Where(a => a.Id < 28), a => Assert.False(a.EsclusaDaCorreggo));
    }

    [Fact]
    public void Le_azioni_di_bruciature_sconto_e_punti_sprint_valgono_secondo_il_box()
    {
        var azioni = Agenzia("Coopfi").cambiStrutturali.ToDictionary(a => a.Id);

        foreach (var id in new[] { 8, 9 })
        {
            var regola = Assert.Single(Assert.Single(azioni[id].Condizione).Regole);
            Assert.True(regola.isBox);
            Assert.Equal("descrizione", regola.Campo);
            Assert.Equal(OperatoreCondizione.Contains, regola.Operatore);
            Assert.Equal("PER CARTA SOCIO", regola.Value);
        }

        //Cambia sconto: txt_sconto oppure sconto_piccolo stampati; Aggiungi sconto: nessuno dei due.
        Assert.Equal(new[] { "txt_sconto", "sconto_piccolo" }, azioni[2].Condizione.Select(b => b.Regole[0].Campo));
        Assert.All(azioni[2].Condizione, b => Assert.Equal(new[] { OperatoreCondizione.Exist, OperatoreCondizione.NotEquals }, b.Regole.Select(r => r.Operatore)));
        Assert.Equal(4, azioni[24].Condizione.Count);
        Assert.All(azioni[24].Condizione, b => Assert.Equal(new[] { "txt_sconto", "sconto_piccolo" }, b.Regole.Select(r => r.Campo)));

        var sprint = Assert.Single(Assert.Single(azioni[15].Condizione).Regole);
        Assert.False(sprint.isBox);
        Assert.Equal("codiceBox", sprint.Campo);
        Assert.Equal(OperatoreCondizione.Equals, sprint.Operatore);
        Assert.Equal("BOX_SPRINT", sprint.Value);
    }

    [Fact]
    public void Un_salvataggio_dalla_pagina_Agenzia_Plugin_non_perde_i_gruppi()
    {
        var riletto = JsonConvert.DeserializeObject<AgenziaCustomPlugin>(JsonConvert.SerializeObject(Agenzia("Coopfi")))!;

        Assert.Equal(2, riletto.gruppiAzioni!.Count);
        Assert.Equal("Aggiungi prezzo info pack", riletto.gruppiAzioni[0].TitoloAlternativo);
        Assert.Single(riletto.gruppiAzioni[0].CondizioneTitolo);
        var dicitura = riletto.cambiStrutturali.Single(a => a.Id == 29);
        Assert.Equal("infopack", dicitura.Gruppo);
        Assert.Equal("cad.", dicitura.VoceNelGruppo);
        Assert.True(dicitura.EsclusaDaCorreggo);
    }

    [Theory]
    [InlineData("Edro21")]
    [InlineData("Famila")]
    public void Gli_altri_clienti_restano_senza_gruppi_anche_dopo_un_salvataggio(string cliente)
    {
        var agenzia = Agenzia(cliente);
        Assert.Null(agenzia.gruppiAzioni);
        Assert.All(agenzia.cambiStrutturali, a => Assert.Null(a.Gruppo));

        //Il salvataggio riscrive il file dal modello: le chiavi nuove non devono comparire da sole.
        var salvato = JsonConvert.SerializeObject(agenzia);
        Assert.DoesNotContain("gruppiAzioni", salvato);
        //Il campo Gruppo dell'azione ("Gruppo":), non la parola: Edro21 ha una regola con il valore "Gruppo".
        Assert.DoesNotContain("\"Gruppo\":", salvato);
        Assert.DoesNotContain("VoceNelGruppo", salvato);
        Assert.DoesNotContain("EsclusaDaCorreggo", salvato);
    }

    [Fact]
    public void Al_Plugin_i_gruppi_arrivano_con_i_nomi_che_legge()
    {
        //Come la serializza CustomPlugin/getCustomPlugin (nomi camelCase).
        var testo = System.Text.Json.JsonSerializer.Serialize(Agenzia("Coopfi"),
            new JsonSerializerOptions { PropertyNamingPolicy = JsonNamingPolicy.CamelCase });

        Assert.Contains("\"gruppiAzioni\":[", testo);
        Assert.Contains("\"titoloAlternativo\":\"Aggiungi prezzo info pack\"", testo);
        Assert.Contains("\"condizioneTitolo\":[", testo);
        Assert.Contains("\"campoSpunta\":\"prezzo_info_pack\"", testo);
        Assert.Contains("\"voceNelGruppo\":\"cad.\"", testo);
        Assert.Contains("\"esclusaDaCorreggo\":true", testo);
    }
}
