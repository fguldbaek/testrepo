export type Book = {
  id: string;
  copyNumber: string;
  title: string;
  author: string;
};

export type Borrower = {
  id: string;
  studentNumber: string;
  name: string;
};

export type Loan = {
  id: string;
  bookId: string;
  borrowerId: string;
  borrowedAt: string;
  returnedAt: string | null;
};

export type CreateBookRequest = Pick<Book, 'copyNumber' | 'title' | 'author'>;
export type CreateBorrowerRequest = Pick<Borrower, 'studentNumber' | 'name'>;
export type CreateLoanRequest = Pick<Loan, 'bookId' | 'borrowerId'>;
export type ApiError = { code: string; message: string };
export type FeatureModule = {
  path: string;
  label: string;
  Component: import('react').ComponentType;
};
