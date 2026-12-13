using Microsoft.EntityFrameworkCore;

namespace SchoolLoans.Api.Data;

public sealed class SchoolDbContext(DbContextOptions<SchoolDbContext> options) : DbContext(options)
{
    public DbSet<BookEntity> Books => Set<BookEntity>();
    public DbSet<BorrowerEntity> Borrowers => Set<BorrowerEntity>();
    public DbSet<LoanEntity> Loans => Set<LoanEntity>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        var books = model.Entity<BookEntity>();
        books.HasKey(book => book.Id);
        books.Property(book => book.CopyNumber).IsRequired().UseCollation("BINARY");
        books.Property(book => book.Title).IsRequired();
        books.Property(book => book.Author).IsRequired();
        books.HasIndex(book => book.CopyNumber).IsUnique();

        var borrowers = model.Entity<BorrowerEntity>();
        borrowers.HasKey(borrower => borrower.Id);
        borrowers.Property(borrower => borrower.StudentNumber).IsRequired().UseCollation("BINARY");
        borrowers.Property(borrower => borrower.Name).IsRequired();
        borrowers.HasIndex(borrower => borrower.StudentNumber).IsUnique();

        var loans = model.Entity<LoanEntity>();
        loans.HasKey(loan => loan.Id);
        loans.HasOne<BookEntity>().WithMany().HasForeignKey(loan => loan.BookId)
            .OnDelete(DeleteBehavior.Restrict);
        loans.HasOne<BorrowerEntity>().WithMany().HasForeignKey(loan => loan.BorrowerId)
            .OnDelete(DeleteBehavior.Restrict);
        loans.HasIndex(loan => loan.BookId).IsUnique().HasFilter("\"ReturnedAt\" IS NULL");
    }

    private void Normalize()
    {
        foreach (var entry in ChangeTracker.Entries<BookEntity>()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.CopyNumber = entry.Entity.CopyNumber.Trim();
            entry.Entity.Title = entry.Entity.Title.Trim();
            entry.Entity.Author = entry.Entity.Author.Trim();
        }
        foreach (var entry in ChangeTracker.Entries<BorrowerEntity>()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.StudentNumber = entry.Entity.StudentNumber.Trim();
            entry.Entity.Name = entry.Entity.Name.Trim();
        }
        foreach (var entry in ChangeTracker.Entries<LoanEntity>()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified))
        {
            entry.Entity.BorrowedAt = entry.Entity.BorrowedAt.ToUniversalTime();
            entry.Entity.ReturnedAt = entry.Entity.ReturnedAt?.ToUniversalTime();
        }
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        Normalize();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess,
        CancellationToken cancellationToken = default)
    {
        Normalize();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }
}
