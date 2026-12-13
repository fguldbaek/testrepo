namespace SchoolLoans.Api.Data;

public sealed class BookEntity
{
    public Guid Id { get; set; }
    public string CopyNumber { get; set; } = "";
    public string Title { get; set; } = "";
    public string Author { get; set; } = "";
}

public sealed class BorrowerEntity
{
    public Guid Id { get; set; }
    public string StudentNumber { get; set; } = "";
    public string Name { get; set; } = "";
}

public sealed class LoanEntity
{
    public Guid Id { get; set; }
    public Guid BookId { get; set; }
    public Guid BorrowerId { get; set; }
    public DateTimeOffset BorrowedAt { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
}
