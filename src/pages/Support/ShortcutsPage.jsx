import React, { useState, useEffect } from 'react';
import { getShortcuts, searchShortcuts, createShortcut } from '../../Services/widget';
import { toast } from 'react-toastify';
import { Accordion, AccordionItem, AccordionHeader, AccordionBody, Pagination, PaginationItem, PaginationLink, Button } from 'reactstrap';
import 'bootstrap/dist/css/bootstrap.min.css';

const ShortcutsPage = () => {
  const [siteId, setSiteId] = useState(null);
  const [shortcuts, setShortcuts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [newShortcut, setNewShortcut] = useState({ shortcut_name: '', message_content: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSearchPerformed, setIsSearchPerformed] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage] = useState(5);
  const [openAccordion, setOpenAccordion] = useState(null);
  useEffect(() => {
    // Fetch site_id from localStorage
    const storedSiteId = localStorage.getItem('site_id');
    if (storedSiteId) {
      setSiteId(storedSiteId);
    } else {
      toast.error('Site ID not found in localStorage. Please log in again.');
    }
  }, []);

  useEffect(() => {
    if (!siteId) return;
    const fetchShortcuts = async () => {
      try {
        const data = await getShortcuts(siteId);
        setShortcuts(data);
        setIsSearchPerformed(false);
        setCurrentPage(1);

      } catch (err) {
        toast.error('Failed to fetch shortcuts.');
      }
    };
    fetchShortcuts();
  }, [siteId]);

  const handleSearch = async () => {
    if (!siteId) {
      toast.error('Site ID not found. Cannot search shortcuts.');
      return;
    }
    // CHANGE: Validate search query
    const trimmedQuery = searchQuery.trim();
    if (!trimmedQuery) {
      // Revert to all shortcuts if query is empty
      try {
        const data = await getShortcuts(siteId);
        setShortcuts(data);
        setIsSearchPerformed(false);
        setCurrentPage(1); // Reset to first page

        return;
      } catch (err) {
        toast.error('Failed to fetch shortcuts.');
        return;
      }
    }

    try {
      const encodedQuery = encodeURIComponent(trimmedQuery);
      const data = await searchShortcuts(siteId, encodedQuery);
      console.log('[ShortcutsPage.jsx] searchShortcuts Response:', { query: trimmedQuery, data });
      setShortcuts(data);
      setIsSearchPerformed(true);
      setCurrentPage(1); // Reset to first page
      // if (/^\d+$/.test(trimmedQuery)) {
      //   toast.warn('Search by shortcut name or content, not by ID.');
      // }
    } catch (err) {
      toast.error('Failed to search shortcuts: ' + (err.message || 'Unknown error'));
    }
  };

  const handleCreateShortcut = async (e) => {
    e.preventDefault();
    if (!siteId) {
      toast.error('Site ID not found. Cannot create shortcut.');
      return;
    }
    // CHANGE: Updated validation to use shortcut_name and message_content
    if (!newShortcut.shortcut_name.trim() || !newShortcut.message_content.trim()) {
      toast.error('Shortcut name and content are required.');
      return;
    }
    if (newShortcut.shortcut_name.length > 100) {
      toast.error('Shortcut name cannot exceed 100 characters.');
      return;
    }
    if (newShortcut.message_content.length > 1000) {
      toast.error('Content cannot exceed 1000 characters.');
      return;
    }

    setIsSubmitting(true);
    try {
      // CHANGE: Updated payload to use shortcut_name and message_content
      const data = { ...newShortcut, site_id: Number(siteId) };
      await createShortcut(data);
      toast.success('Shortcut created!');
      setNewShortcut({ shortcut_name: '', message_content: '' });
      const updatedShortcuts = await getShortcuts(siteId);
      setShortcuts(updatedShortcuts);
      setIsSearchPerformed(false);
      setCurrentPage(1);
    } catch (err) {
      if (err.response && err.response.status === 422) {
        const errorDetails = err.response.data?.detail || 'Invalid data provided.';
        toast.error(`Failed to create shortcut: ${errorDetails}`);
      } else {
        toast.error(err.message || 'Failed to create shortcut.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSearchInputChange = (e) => {
    const value = e.target.value;
    setSearchQuery(value);
    if (!value.trim()) {
      // Revert to all shortcuts when query is cleared
      getShortcuts(siteId)
        .then((data) => {
          setShortcuts(data);
          setIsSearchPerformed(false);
          setCurrentPage(1); // Reset to first page
        })
        .catch((err) => {
          toast.error('Failed to fetch shortcuts.');
        });
    }
  };
  const handleCopyContent = async (content) => {
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Content copied to clipboard!');
    } catch (err) {
      toast.error('Failed to copy content: ' + (err.message || 'Unknown error'));
    }
  };

  // CHANGE: Pagination logic
  const indexOfLastItem = currentPage * itemsPerPage;
  const indexOfFirstItem = indexOfLastItem - itemsPerPage;
  const currentShortcuts = shortcuts.slice(indexOfFirstItem, indexOfLastItem);
  const totalPages = Math.ceil(shortcuts.length / itemsPerPage);

  const paginate = (pageNumber) => {
    if (pageNumber >= 1 && pageNumber <= totalPages) {
      setCurrentPage(pageNumber);
      setOpenAccordion(null); // Close all accordions when changing pages
    }
  };

  // CHANGE: Accordion toggle
  const toggleAccordion = (id) => {
    setOpenAccordion(openAccordion === id ? null : id);
  };
  return (
    <div className="container" style={{ marginTop: "70px" }}>
      <h3>Manage Shortcuts</h3>
      <div className="card mb-3">
        <div className="card-body">
          <h5>Create Shortcut</h5>
          <form onSubmit={handleCreateShortcut}>
            <div className="mb-3">
              <label className="form-label">Shortcut Name</label>
              <input
                type="text"
                className="form-control"
                value={newShortcut.shortcut_name}
                onChange={(e) => setNewShortcut({ ...newShortcut, shortcut_name: e.target.value })}
                required
                disabled={isSubmitting}
                maxLength={100}
                aria-label="Shortcut name"
              />
            </div>
            <div className="mb-3">
              <label className="form-label">Content</label>
              <textarea
                className="form-control"
                value={newShortcut.message_content}
                onChange={(e) => setNewShortcut({ ...newShortcut, message_content: e.target.value })}
                required
                disabled={isSubmitting}
                maxLength={1000}
                // rows="4"
                aria-label="Shortcut content"
              ></textarea>
            </div>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Creating...' : 'Create Shortcut'}
            </button>
          </form>
        </div>
      </div>
      <div className="card">
        <div className="card-body">
          <h5>Shortcuts</h5>
          <div className="input-group mb-3">
            <input
              type="text"
              className="form-control"
              value={searchQuery}
              onChange={handleSearchInputChange}
              placeholder="Search shortcuts..."
              aria-label="Search shortcuts"

            />
            <button className="btn btn-primary" onClick={handleSearch} disabled={isSubmitting}>
              Search
            </button>
          </div>
          {isSearchPerformed && shortcuts.length === 0 ? (
            <p className="text-muted">No shortcuts found for "{searchQuery}".</p>
          ) : shortcuts.length === 0 ? (
            <p className="text-muted">No shortcuts available.</p>
          ) : (
            <>
             <p className="text-muted mb-3">
                Showing {indexOfFirstItem + 1}–{Math.min(indexOfLastItem, shortcuts.length)} of {shortcuts.length}{' '}
                {isSearchPerformed ? 'search results' : 'shortcuts'}
              </p>
              <Accordion open={openAccordion} toggle={toggleAccordion}>
                {currentShortcuts.map((shortcut) => (
                  <AccordionItem key={shortcut.id}>
                    <AccordionHeader targetId={shortcut.id.toString()}>
                      <div className="d-flex justify-content-between w-100 align-items-center">
                        <span>{shortcut.shortcut_name}</span>
                        <i
                          className="bi bi-clipboard"
                          onClick={() => handleCopyContent(shortcut.message_content)}
                          style={{ cursor: 'pointer' }}
                        ></i>
                      </div>
                    </AccordionHeader>
                    <AccordionBody accordionId={shortcut.id.toString()}>
                      <p className='p-3'>{shortcut.message_content}</p>
                    </AccordionBody>
                  </AccordionItem>
                ))}
              </Accordion>
              {totalPages > 1 && (
                <Pagination className="mt-3" aria-label="Shortcuts pagination">
                  <PaginationItem disabled={currentPage === 1}>
                    <PaginationLink previous onClick={() => paginate(currentPage - 1)} />
                  </PaginationItem>
                  {[...Array(totalPages)].map((_, index) => (
                    <PaginationItem key={index + 1} active={currentPage === index + 1}>
                      <PaginationLink onClick={() => paginate(index + 1)}>
                        {index + 1}
                      </PaginationLink>
                    </PaginationItem>
                  ))}
                  <PaginationItem disabled={currentPage === totalPages}>
                    <PaginationLink next onClick={() => paginate(currentPage + 1)} />
                  </PaginationItem>
                </Pagination>
              )}
            </>
          )}

        </div>
      </div>
    </div>
  );
};

export default ShortcutsPage;