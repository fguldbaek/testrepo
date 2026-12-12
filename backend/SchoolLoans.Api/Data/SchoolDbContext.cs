using Microsoft.EntityFrameworkCore;

namespace SchoolLoans.Api.Data;

public class SchoolDbContext(DbContextOptions<SchoolDbContext> options) : DbContext(options)
{
    public DbSet<Book> Books => Set<Book>();
    public DbSet<Borrower> Borrowers => Set<Borrower>();
    public DbSet<Loan> Loans => Set<Loan>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<Book>(entity =>
        {
            entity.HasKey(book => book.Id);
            entity.Property(book => book.CopyNumber).IsRequired();
            entity.Property(book => book.Title).IsRequired();
            entity.Property(book => book.Author).IsRequired();
            entity.HasIndex(book => book.CopyNumber).IsUnique();
        });
        modelBuilder.Entity<Borrower>(entity =>
        {
            entity.HasKey(borrower => borrower.Id);
            entity.Property(borrower => borrower.StudentNumber).IsRequired();
            entity.Property(borrower => borrower.Name).IsRequired();
            entity.HasIndex(borrower => borrower.StudentNumber).IsUnique();
        });
        modelBuilder.Entity<Loan>(entity =>
        {
            entity.HasKey(loan => loan.Id);
            entity.HasOne<Book>().WithMany().HasForeignKey(loan => loan.BookId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasOne<Borrower>().WithMany().HasForeignKey(loan => loan.BorrowerId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(loan => loan.BookId).IsUnique()
                .HasFilter("\"ReturnedAt\" IS NULL");
        });
    }
}
