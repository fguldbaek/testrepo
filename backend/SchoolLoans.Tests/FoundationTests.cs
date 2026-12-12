using System.Net;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SchoolLoans.Api.Data;
using Xunit;

namespace SchoolLoans.Tests;

public class FoundationTests
{
    [Fact]
    public async Task ApplicationStartsAndFactoriesHaveIsolatedDatabases()
    {
        using var first = new TestAppFactory();
        using var second = new TestAppFactory();
        using var client = first.CreateClient();
        using var otherClient = second.CreateClient();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/")).StatusCode);
        using var firstScope = first.Services.CreateScope();
        using var secondScope = second.Services.CreateScope();
        var firstDb = firstScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var secondDb = secondScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        firstDb.Books.Add(NewBook());
        await firstDb.SaveChangesAsync();
        Assert.Equal(1, await firstDb.Books.CountAsync());
        Assert.Empty(await secondDb.Books.ToListAsync());
    }

    [Fact]
    public async Task LoanRequiresExistingBookAndBorrower()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        db.Loans.Add(new Loan
        {
            Id = Guid.NewGuid(), BookId = Guid.NewGuid(), BorrowerId = Guid.NewGuid(),
            BorrowedAt = DateTimeOffset.UtcNow
        });
        var error = await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
        Assert.Equal(19, Assert.IsType<SqliteException>(error.InnerException).SqliteErrorCode);
    }

    [Fact]
    public async Task SeparateConcurrentContextsAllowOnlyOneActiveLoanAndPreserveHistory()
    {
        using var factory = new TestAppFactory();
        using var client = factory.CreateClient();
        var book = NewBook();
        var borrower = new Borrower
        {
            Id = Guid.NewGuid(), StudentNumber = "E-1", Name = "Elev"
        };
        using (var seedScope = factory.Services.CreateScope())
        {
            var seed = seedScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
            seed.AddRange(book, borrower);
            await seed.SaveChangesAsync();
        }

        using var scope1 = factory.Services.CreateScope();
        using var scope2 = factory.Services.CreateScope();
        var db1 = scope1.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var db2 = scope2.ServiceProvider.GetRequiredService<SchoolDbContext>();
        Assert.NotSame(db1.Database.GetDbConnection(), db2.Database.GetDbConnection());
        var start = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        async Task<bool> TryCheckout(SchoolDbContext db)
        {
            db.Loans.Add(new Loan
            {
                Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
                BorrowedAt = DateTimeOffset.UtcNow
            });
            await start.Task;
            try
            {
                await db.SaveChangesAsync();
                return true;
            }
            catch (DbUpdateException error) when
                (error.InnerException is SqliteException { SqliteErrorCode: 19 })
            {
                return false;
            }
        }

        var first = Task.Run(() => TryCheckout(db1));
        var second = Task.Run(() => TryCheckout(db2));
        start.SetResult(true);
        var results = await Task.WhenAll(first, second);
        Assert.Single(results.Where(success => success));
        Assert.Single(results.Where(success => !success));

        using var verifyScope = factory.Services.CreateScope();
        var verify = verifyScope.ServiceProvider.GetRequiredService<SchoolDbContext>();
        var loan = await verify.Loans.SingleAsync();
        loan.ReturnedAt = DateTimeOffset.UtcNow;
        await verify.SaveChangesAsync();
        verify.Loans.Add(new Loan
        {
            Id = Guid.NewGuid(), BookId = book.Id, BorrowerId = borrower.Id,
            BorrowedAt = DateTimeOffset.UtcNow
        });
        await verify.SaveChangesAsync();
        Assert.Equal(2, await verify.Loans.CountAsync());
        Assert.Equal(1, await verify.Loans.CountAsync(item => item.ReturnedAt == null));
    }

    private static Book NewBook() => new()
    {
        Id = Guid.NewGuid(), CopyNumber = "B-1", Title = "En bog", Author = "Forfatter"
    };
}
