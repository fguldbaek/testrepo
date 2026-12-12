using Microsoft.EntityFrameworkCore;

namespace SchoolLoans.Api.Data;

public class SchoolDbContext(DbContextOptions<SchoolDbContext> options) : DbContext(options)
{
    public DbSet<Book> Books => Set<Book>();
    public DbSet<Borrower> Borrowers => Set<Borrower>();
    public DbSet<Loan> Loans => Set<Loan>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var books = modelBuilder.Entity<Book>();
        books.HasKey(book => book.Id);
        books.Property(book => book.CopyNumber).IsRequired();
        books.Property(book => book.Title).IsRequired();
        books.Property(book => book.Author).IsRequired();
        books.HasIndex(book => book.CopyNumber).IsUnique();

        var borrowers = modelBuilder.Entity<Borrower>();
        borrowers.HasKey(borrower => borrower.Id);
        borrowers.Property(borrower => borrower.StudentNumber).IsRequired();
        borrowers.Property(borrower => borrower.Name).IsRequired();
        borrowers.HasIndex(borrower => borrower.StudentNumber).IsUnique();

        var loans = modelBuilder.Entity<Loan>();
        loans.HasKey(loan => loan.Id);
        loans.Property(loan => loan.BorrowedAt).IsRequired();
        loans.HasOne<Book>().WithMany().HasForeignKey(loan => loan.BookId)
            .OnDelete(DeleteBehavior.Restrict);
        loans.HasOne<Borrower>().WithMany().HasForeignKey(loan => loan.BorrowerId)
            .OnDelete(DeleteBehavior.Restrict);
        loans.HasIndex(loan => loan.BookId).IsUnique()
            .HasFilter("\"ReturnedAt\" IS NULL");
    }
}
