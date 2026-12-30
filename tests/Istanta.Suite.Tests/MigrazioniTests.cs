using Istanta.Models;
using Istanta.Models_2;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace Istanta.Suite.Tests;

/// <summary>
/// I20-994: i due contesti passano alle migration di EF, partendo da una Baseline vuota,
/// e la prima migration vera allarga articoli.ean a 300 e Attivita.contract a 5000.
/// I20-1106: la seconda crea promo_backup, e le migration pendenti le applica Istanta all'avvio,
/// perche' sul compilato distribuito in produzione dotnet ef non c'e'. Le TimestampSenzaFuso
/// riallineano gli snapshot al modello che gira davvero, con il comportamento legacy di Npgsql sui
/// timestamp, senza toccare lo schema.
/// Nessun test si connette a un database: i contesti si costruiscono dalle fabbriche di
/// design time, con una connessione che non punta a niente.
/// </summary>
public class MigrazioniTests
{
    private static edro21_dbContext Contesto1() => new FabbricaDesignTimeContesto1().CreateDbContext(Array.Empty<string>());
    private static Edro21_DbContext2 Contesto2() => new FabbricaDesignTimeContesto2().CreateDbContext(Array.Empty<string>());

    [Fact]
    public void Nel_modello_ean_e_lungo_300_e_contract_5000()
    {
        using var ctx = Contesto1();

        Assert.Equal(300, ctx.Model.FindEntityType(typeof(Articoli))!.FindProperty(nameof(Articoli.Ean))!.GetMaxLength());
        Assert.Equal(5000, ctx.Model.FindEntityType(typeof(Attivitum))!.FindProperty(nameof(Attivitum.Contract))!.GetMaxLength());
    }

    // Condividono la connessione: con la tabella predefinita ognuno leggerebbe le migration dell'altro.
    [Fact]
    public void I_due_contesti_hanno_ognuno_la_sua_tabella_di_storico()
    {
        using var ctx1 = Contesto1();
        using var ctx2 = Contesto2();

        var storico1 = RelationalOptionsExtension.Extract(ctx1.GetService<IDbContextOptions>()).MigrationsHistoryTableName;
        var storico2 = RelationalOptionsExtension.Extract(ctx2.GetService<IDbContextOptions>()).MigrationsHistoryTableName;

        Assert.Equal("__EFMigrationsHistory_ctx1", storico1);
        Assert.Equal("__EFMigrationsHistory_ctx2", storico2);
    }

    // Program.cs registra i contesti con lo stesso metodo delle fabbriche: la tabella di
    // storico dell'applicazione e quella di dotnet ef non possono separarsi.
    [Fact]
    public void L_applicazione_registra_i_contesti_con_le_stesse_tabelle_di_storico()
    {
        var programma = File.ReadAllText(TrovaFile("Istanta/Program.cs"));

        Assert.Contains("AddDbContextFactory<edro21_dbContext>(options => Migrazioni.UsaPostgres(", programma);
        Assert.Contains("Migrazioni.StoricoContesto1", programma);
        Assert.Contains("AddDbContextFactory<Edro21_DbContext2>(options => Migrazioni.UsaPostgres(", programma);
        Assert.Contains("Migrazioni.StoricoContesto2", programma);
    }

    // I20-1106: le migration pendenti si applicano all'avvio, perche' sul compilato distribuito
    // dotnet ef non c'e'. Program.cs deve chiamare proprio questo metodo, che ha l'interruttore.
    [Fact]
    public void L_applicazione_applica_le_migration_all_avvio()
    {
        var programma = File.ReadAllText(TrovaFile("Istanta/Program.cs"));

        Assert.Contains("Migrazioni.ApplicaAllAvvio(app.Services, app.Configuration, app.Logger)", programma);
    }

    [Fact]
    public void L_interruttore_vale_true_se_manca_e_false_lo_spegne()
    {
        Assert.True(Migrazioni.DaApplicareAllAvvio(new ConfigurationBuilder().Build()));
        Assert.True(Migrazioni.DaApplicareAllAvvio(Configurazione("true")));
        Assert.False(Migrazioni.DaApplicareAllAvvio(Configurazione("false")));
    }

    // Spento, non deve nemmeno cercare i contesti: con un contenitore vuoto, cercarli lancerebbe.
    [Fact]
    public void Con_l_interruttore_spento_non_si_toccano_i_contesti()
    {
        var servizi = new ServiceCollection().BuildServiceProvider();

        Migrazioni.ApplicaAllAvvio(servizi, Configurazione("false"), NullLogger.Instance);
    }

    // Acceso, con un contenitore senza contesti registrati si ferma subito: e' il segno che li cerca.
    [Fact]
    public void Con_l_interruttore_acceso_cerca_i_contesti()
    {
        var servizi = new ServiceCollection().BuildServiceProvider();

        Assert.Throws<InvalidOperationException>(() => Migrazioni.ApplicaAllAvvio(servizi, Configurazione("true"), NullLogger.Instance));
    }

    // I20-1106: il bundle crea lo schema della Baseline; cio' che arriva con una migration lo crea
    // Istanta all'avvio. Se qualcuno aggiungesse promo_backup anche al DDL, al primo avvio la
    // migration la troverebbe gia' creata e l'applicazione si fermerebbe.
    [Fact]
    public void Il_DDL_del_bundle_resta_lo_schema_della_Baseline()
    {
        var ddl = File.ReadAllText(TrovaFile("docker/istanta-correggo/schemas/istanta/01-istanta.sql"));

        Assert.DoesNotContain("promo_backup", ddl);
        Assert.DoesNotContain("__EFMigrationsHistory", ddl);
    }

    private static IConfiguration Configurazione(string valore)
    {
        return new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { [Migrazioni.ChiaveApplicaAllAvvio] = valore })
            .Build();
    }

    [Fact]
    public void Le_migration_sono_quelle_attese_e_in_ordine()
    {
        using var ctx1 = Contesto1();
        using var ctx2 = Contesto2();

        var nomi1 = ctx1.GetService<IMigrationsAssembly>().Migrations.Keys.Select(NomeSenzaData).ToList();
        var nomi2 = ctx2.GetService<IMigrationsAssembly>().Migrations.Keys.Select(NomeSenzaData).ToList();

        Assert.Equal(new[] { "Baseline", "EanA300ContractA5000", "TimestampSenzaFuso", "DateModificaTracciato", "LavorazioniRecordAttivo", "LavorazioniRecordDerivato" }, nomi1);
        Assert.Equal(new[] { "Baseline", "PromoBackup", "TimestampSenzaFuso", "DateModificaTracciato", "LavorazioniRecordAttivo", "LavorazioniRecordDerivato", "MenaboRefSenzaBlocco" }, nomi2);
    }

    // Lo schema c'e' gia' su ogni database: la Baseline lo registra e basta.
    [Fact]
    public void Le_due_Baseline_non_toccano_lo_schema()
    {
        foreach (var ctx in new DbContext[] { Contesto1(), Contesto2() })
        {
            using (ctx)
            {
                var baseline = CreaMigration(ctx, "Baseline");

                Assert.Empty(baseline.UpOperations);
                Assert.Empty(baseline.DownOperations);
            }
        }
    }

    // I20-1106: gli snapshot erano stati generati senza il comportamento legacy di Npgsql, e le
    // colonne DateTime senza tipo esplicito vi risultavano "with time zone". Le colonne diverse
    // stanno tutte in entita' raggiunte per navigazione, senza ToTable, che nessun database ha:
    // le TimestampSenzaFuso registrano lo snapshot giusto e non toccano lo schema, come la Baseline.
    [Fact]
    public void Le_TimestampSenzaFuso_riallineano_lo_snapshot_senza_toccare_lo_schema()
    {
        foreach (var ctx in new DbContext[] { Contesto1(), Contesto2() })
        {
            using (ctx)
            {
                var migration = CreaMigration(ctx, "TimestampSenzaFuso");

                Assert.Empty(migration.UpOperations);
                Assert.Empty(migration.DownOperations);
            }
        }
    }

    // I20-1106: a runtime un DateTime senza HasColumnType e' "timestamp without time zone"; anche
    // qui, e per dotnet ef, deve esserlo, su una colonna che nessun mapping configura. Se questo
    // test fallisce, gli snapshot che si generano descrivono un modello diverso da quello che gira.
    [Fact]
    public void Il_modello_di_design_time_usa_i_timestamp_senza_fuso_come_a_runtime()
    {
        using var ctx1 = Contesto1();

        var dataRegistrazione = ctx1.Model.FindEntityType(typeof(Promo))!.FindProperty(nameof(Promo.DataRegistrazione))!;

        Assert.Equal("timestamp without time zone", dataRegistrazione.GetColumnType());
    }

    // I20-1106: gli switch di Npgsql stanno in un posto solo, e Program.cs e le due fabbriche di
    // design time li prendono da li'.
    [Fact]
    public void L_applicazione_e_le_fabbriche_impostano_gli_switch_di_Npgsql_da_Migrazioni()
    {
        var programma = File.ReadAllText(TrovaFile("Istanta/Program.cs"));
        var migrazioni = File.ReadAllText(TrovaFile("Istanta/Models/Migrazioni.cs"));

        Assert.Contains("Migrazioni.ImpostaComportamentoNpgsql();", programma);
        Assert.DoesNotContain("AppContext.SetSwitch(\"Npgsql", programma);
        Assert.Equal(2, migrazioni.Split("Migrazioni.ImpostaComportamentoNpgsql();").Length - 1);
    }

    [Fact]
    public void La_migration_allarga_soltanto_ean_e_contract()
    {
        using var ctx = Contesto1();

        var operazioni = CreaMigration(ctx, "EanA300ContractA5000").UpOperations;

        Assert.Equal(2, operazioni.Count);
        Assert.All(operazioni, o => Assert.IsType<AlterColumnOperation>(o));

        var contract = operazioni.Cast<AlterColumnOperation>().Single(o => o.Table == "Attivita" && o.Name == "contract");
        Assert.Equal(5000, contract.MaxLength);
        Assert.Equal(500, contract.OldColumn.MaxLength);
        Assert.False(contract.IsNullable);

        var ean = operazioni.Cast<AlterColumnOperation>().Single(o => o.Table == "articoli" && o.Name == "ean");
        Assert.Equal(300, ean.MaxLength);
        Assert.Equal(30, ean.OldColumn.MaxLength);
        Assert.True(ean.IsNullable);
    }

    // I20-1106: la migration crea la sola tabella dei backup, con la chiave esterna in cascata
    // verso promo e l'indice sulla promo. Giu', toglie la tabella e basta.
    [Fact]
    public void La_migration_PromoBackup_crea_solo_la_tabella_promo_backup()
    {
        using var ctx = Contesto2();

        var migration = CreaMigration(ctx, "PromoBackup");

        Assert.Equal(2, migration.UpOperations.Count);
        var tabella = Assert.IsType<CreateTableOperation>(migration.UpOperations[0]);
        Assert.Equal("promo_backup", tabella.Name);
        Assert.Equal(new[] { "id", "id_promo", "tipo", "data_backup", "origine", "conteggio", "contenuto" }, tabella.Columns.Select(c => c.Name).ToArray());
        Assert.Equal("text", tabella.Columns.Single(c => c.Name == "contenuto").ColumnType);
        Assert.Equal(200, tabella.Columns.Single(c => c.Name == "origine").MaxLength);
        var fk = Assert.Single(tabella.ForeignKeys);
        Assert.Equal("promo", fk.PrincipalTable);
        Assert.Equal(ReferentialAction.Cascade, fk.OnDelete);
        var indice = Assert.IsType<CreateIndexOperation>(migration.UpOperations[1]);
        Assert.Equal("promo_backup", indice.Table);
        Assert.Equal(new[] { "id_promo" }, indice.Columns);

        var giu = Assert.Single(migration.DownOperations);
        Assert.Equal("promo_backup", Assert.IsType<DropTableOperation>(giu).Name);
    }

    // Le date di modifica dei record dei tracciati: due colonne nullable in promo_tracciati_records, e
    // le righe che esistono gia' partono con la data di modifica uguale a quella di registrazione.
    [Fact]
    public void La_migration_DateModificaTracciato_aggiunge_le_due_date_e_riempie_la_data_di_modifica()
    {
        using var ctx = Contesto2();

        var migration = CreaMigration(ctx, "DateModificaTracciato");

        Assert.Equal(3, migration.UpOperations.Count);
        var colonne = migration.UpOperations.Take(2).Cast<AddColumnOperation>().ToList();
        Assert.All(colonne, c =>
        {
            Assert.Equal("promo_tracciati_records", c.Table);
            Assert.Equal("timestamp without time zone", c.ColumnType);
            Assert.True(c.IsNullable);
        });
        Assert.Equal(new[] { "data_modifica", "data_modifica_strutturale" }, colonne.Select(c => c.Name).ToArray());
        var riempi = Assert.IsType<SqlOperation>(migration.UpOperations[2]);
        Assert.Contains("UPDATE promo_tracciati_records SET data_modifica = data_registrazione", riempi.Sql);

        Assert.Equal(new[] { "data_modifica", "data_modifica_strutturale" },
            migration.DownOperations.Cast<DropColumnOperation>().Select(o => o.Name).ToArray());
    }

    // Nel primo contesto PromoTracciatiRecord e' un'entita' raggiunta per navigazione, senza tabella
    // vera: la migration omonima riallinea solo lo snapshot, e un ALTER farebbe fallire l'avvio.
    [Fact]
    public void La_migration_DateModificaTracciato_del_primo_contesto_non_tocca_lo_schema()
    {
        using var ctx = Contesto1();

        var migration = CreaMigration(ctx, "DateModificaTracciato");

        Assert.Empty(migration.UpOperations);
        Assert.Empty(migration.DownOperations);
    }

    // TASK-0d7deb14: menabo_ref non la scrive piu' nessuno (PR #474). La migration cambia soltanto la
    // chiave esterna verso promo_tracciati_records, che diventa ON DELETE SET NULL: le righe rimaste non
    // impediscono di eliminare un record del tracciato, e la tabella con i suoi dati resta.
    [Fact]
    public void La_migration_MenaboRefSenzaBlocco_porta_la_chiave_del_record_a_set_null()
    {
        using var ctx = Contesto2();

        var migration = CreaMigration(ctx, "MenaboRefSenzaBlocco");

        Assert.Equal(2, migration.UpOperations.Count);
        var via = Assert.IsType<DropForeignKeyOperation>(migration.UpOperations[0]);
        Assert.Equal("menabo_ref", via.Table);
        Assert.Equal("FK_menabo_promo_tracciati_records", via.Name);
        var nuova = Assert.IsType<AddForeignKeyOperation>(migration.UpOperations[1]);
        Assert.Equal("menabo_ref", nuova.Table);
        Assert.Equal("FK_menabo_promo_tracciati_records", nuova.Name);
        Assert.Equal(new[] { "id_record" }, nuova.Columns);
        Assert.Equal("promo_tracciati_records", nuova.PrincipalTable);
        Assert.Equal(ReferentialAction.SetNull, nuova.OnDelete);

        var giu = migration.DownOperations.OfType<AddForeignKeyOperation>().Single();
        Assert.Equal(ReferentialAction.NoAction, giu.OnDelete);
    }

    [Fact]
    public void Nel_modello_eliminare_un_record_svuota_il_collegamento_del_menabo()
    {
        using var ctx = Contesto2();

        var fk = ctx.Model.FindEntityType(typeof(MenaboRef))!.GetForeignKeys()
            .Single(f => f.PrincipalEntityType.ClrType == typeof(PromoTracciatiRecord));

        Assert.Equal(DeleteBehavior.SetNull, fk.DeleteBehavior);
    }

    // Se qualcuno cambia il modello senza generare la migration, questo test lo dice prima che
    // un database resti indietro senza che nessuno lo sappia.
    [Fact]
    public void Il_modello_non_ha_modifiche_senza_migration()
    {
        foreach (var ctx in new DbContext[] { Contesto1(), Contesto2() })
        {
            using (ctx)
            {
                var snapshot = ctx.GetService<IMigrationsAssembly>().ModelSnapshot!.Model;
                if (snapshot is IMutableModel modificabile)
                {
                    snapshot = modificabile.FinalizeModel();
                }
                snapshot = ctx.GetService<IModelRuntimeInitializer>().Initialize(snapshot);

                var differenze = ctx.GetService<IMigrationsModelDiffer>().GetDifferences(
                    snapshot.GetRelationalModel(),
                    ctx.GetService<IDesignTimeModel>().Model.GetRelationalModel());

                Assert.Empty(differenze);
            }
        }
    }

    [Theory]
    [InlineData(30)]
    [InlineData(31)]
    [InlineData(300)]
    public void Un_ean_entro_i_300_caratteri_non_si_tronca(int lunghezza)
    {
        var ean = new string('8', lunghezza);

        Assert.Equal(ean, LimitiColonne.TroncaEan(ean));
    }

    [Fact]
    public void Un_ean_oltre_i_300_caratteri_si_tronca_a_300()
    {
        var ean = new string('8', 301);

        Assert.Equal(new string('8', 300), LimitiColonne.TroncaEan(ean));
    }

    [Fact]
    public void Un_ean_mancante_resta_mancante()
    {
        Assert.Null(LimitiColonne.TroncaEan(null!));
        Assert.Equal("", LimitiColonne.TroncaEan(""));
    }

    private static Migration CreaMigration(DbContext ctx, string nome)
    {
        var assembly = ctx.GetService<IMigrationsAssembly>();
        var voce = assembly.Migrations.Single(m => NomeSenzaData(m.Key) == nome);
        return assembly.CreateMigration(voce.Value, ctx.Database.ProviderName!);
    }

    // Gli identificativi sono "20260930090246_Baseline": la data dipende da quando e' stata generata.
    private static string NomeSenzaData(string id) => id.Substring(id.IndexOf('_') + 1);

    private static string TrovaFile(string relativo)
    {
        var cartella = new DirectoryInfo(AppContext.BaseDirectory);
        while (cartella != null)
        {
            var candidato = Path.Combine(cartella.FullName, relativo.Replace('/', Path.DirectorySeparatorChar));
            if (File.Exists(candidato))
            {
                return candidato;
            }
            cartella = cartella.Parent;
        }

        throw new FileNotFoundException($"File non trovato risalendo da {AppContext.BaseDirectory}: {relativo}");
    }
}
