import Header from './components/Header';
import Footer from './components/Footer';
import './App.css';

function App() {
  return (
    <div className="app-shell">
      <Header />
      <main className="content">
        <section className="hero">
          <h1>Welcome to Your React Website</h1>
          <p>
            This simple site includes a header, footer, and responsive content
            area built with React and Vite.
          </p>
          <button>Explore More</button>
        </section>
      </main>
      <Footer />
    </div>
  );
}

export default App;
