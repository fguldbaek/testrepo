namespace SchoolLoans.Api.Data;

public class Book
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string CopyNumber { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Author { get; set; } = string.Empty;
}

public class Borrower
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string StudentNumber { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
}

public class Loan
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid BookId { get; set; }
    public Guid BorrowerId { get; set; }
    public DateTimeOffset BorrowedAt { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
}
