import Navbar from '../components/Navbar.jsx'
import BookCard from '../components/BookCard.jsx'
import { books as featuredBooks } from '../data/books.js'
import { useEffect, useState } from 'react'
import api, { getAssetUrl } from '../services/api.js'
import './Home.css'

const Home = () => {
  const [books, setBooks] = useState([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [searchTerm, setSearchTerm] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("All")
  const [selectedCondition, setSelectedCondition] = useState("All")
  const [sortOrder, setSortOrder] = useState("default")

  const loadBooks = async () => {
    setIsLoading(true)
    setLoadError('')
    try {
      const response = await api.get('/books')
      setBooks(response.data.books || [])
    } catch (error) {
      setLoadError(error.response?.data?.message || 'Unable to load books. Please try again.')
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    api.get('/books')
      .then((response) => { if (active) setBooks(response.data.books || []) })
      .catch((error) => {
        if (active) setLoadError(error.response?.data?.message || 'Unable to load books. Please try again.')
      })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [])

  const categories = [...new Set(books.map((book) => book.category))]
  const conditions = [...new Set(books.map((book) => book.condition))]

  const filteredBooks = books
    .filter((book) => {
      const search = searchTerm.toLowerCase()
      return book.title.toLowerCase().includes(search) || book.author.toLowerCase().includes(search)
    })
    .filter((book) => selectedCategory === "All" || book.category === selectedCategory)
    .filter((book) => selectedCondition === "All" || book.condition === selectedCondition)
    .slice()
    .sort((a, b) => {
      if (sortOrder === "low-to-high") return a.price - b.price
      if (sortOrder === "high-to-low") return b.price - a.price
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
    })

  return (
    <div className="home-page">
      <Navbar />

      <section className="home-hero">
        <div className="home-hero-content">
          <span className="hero-eyebrow"><span aria-hidden="true">✦</span> A student book exchange</span>
          <h1>Find your next book.<br /><em>Give old stories a new chapter.</em></h1>
          <p>Discover the books that shaped someone else's story, and find the next one that will shape yours.</p>
          <label className="home-search-box">
            <span aria-hidden="true">⌕</span>
            <input
              type="search"
              placeholder="Search by book title or author..."
              aria-label="Search books by title or author"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </label>
          <div className="hero-actions">
            <a className="hero-browse-button" href="#books">Browse the collection <span aria-hidden="true">↘</span></a>
            <span className="hero-note">Good books deserve another reader.</span>
          </div>
        </div>

        <div className="hero-book-art" role="img" aria-label="A selection of books in the BookSwap collection">
          {featuredBooks.slice(0, 3).map((book, index) => (
            <div className={`hero-cover hero-cover-${index + 1}`} key={book.id}>
              <img src={getAssetUrl(book.image)} alt="" />
            </div>
          ))}
          <div className="hero-art-note">
            <span>THE BOOKSWAP EDIT</span>
            <strong>Stories<br />in good hands.</strong>
          </div>
        </div>
      </section>

      <main className="home-catalog" id="books">
        <div className="catalog-intro">
          <div className="catalog-heading">
            <span className="catalog-kicker">The student bookshelf</span>
            <h2>Well-read books.<br /><em>Ready for a new home.</em></h2>
            <p>Browse thoughtful finds from students in your community.</p>
          </div>
          <div className="catalog-aside">
            <span className="catalog-index">01 / THE COLLECTION</span>
            <span className="books-count">{filteredBooks.length} books to explore</span>
          </div>
        </div>

        <div className="book-filters">
          <span className="filter-heading">Refine your search</span>
          <label>
            <span><i aria-hidden="true">01</i> Category</span>
            <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
              <option value="All">All Categories</option>
              {categories.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>

          <label>
            <span><i aria-hidden="true">02</i> Condition</span>
            <select value={selectedCondition} onChange={(event) => setSelectedCondition(event.target.value)}>
              <option value="All">All Conditions</option>
              {conditions.map((condition) => <option key={condition} value={condition}>{condition}</option>)}
            </select>
          </label>

          <label>
            <span><i aria-hidden="true">03</i> Sort by price</span>
            <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value)}>
              <option value="default">Default Order</option>
              <option value="low-to-high">Price: Low to High</option>
              <option value="high-to-low">Price: High to Low</option>
            </select>
          </label>
        </div>

        {isLoading ? (
          <div className="catalog-feedback" role="status">Loading book listings…</div>
        ) : loadError ? (
          <div className="catalog-feedback catalog-feedback-error" role="alert">
            <p>{loadError}</p>
            <button type="button" onClick={loadBooks}>Try again</button>
          </div>
        ) : filteredBooks.length > 0 ? (
          <div className="books-grid">
            {filteredBooks.map((book) => <BookCard key={book._id || book.id} book={book} />)}
          </div>
        ) : (
          <div className="no-books">
            <span aria-hidden="true">✦</span>
            <h3>No books found</h3>
            <p>Try another title, author, category or condition.</p>
          </div>
        )}
      </main>

      <footer className="home-footer">
        <a className="footer-brand" href="/" aria-label="BookSwap home">
          <span className="editorial-brand-mark" aria-hidden="true">b.</span>
          BookSwap
        </a>
        <span>Read it. Love it. Pass it on.</span>
      </footer>
    </div>
  )
}

export default Home