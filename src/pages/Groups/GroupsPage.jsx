import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Container, Row, Col, Button, Table, Spinner, Alert, Modal, Card, Form, Pagination, Dropdown } from 'react-bootstrap';
import { getGroups, uploadFile } from '../../Services/api.js';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import debounce from 'lodash/debounce';

const GroupListPage = () => {
  const navigate = useNavigate();
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [avatarModal, setAvatarModal] = useState({ isOpen: false, groupId: null, groupName: '' });
  const [selectedFile, setSelectedFile] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [uploading, setUploading] = useState(false);
  const token = localStorage.getItem('accessToken');
  const userId = localStorage.getItem('userId');

  // Conditional logging for development only
  const log = process.env.NODE_ENV === 'development' ? console.log : () => {};

  useEffect(() => {
    const isValidUserId = userId && /^\d+$/.test(userId);
    if (!token || !isValidUserId) {
      setError('Invalid session. Please log in again.');
      setLoading(false);
      navigate('/auth-login');
      return;
    }
const fetchGroups = async () => {
  try {
    setLoading(true);
    const fetchedGroups = await getGroups({ search: searchTerm });
    log('Raw API Response:', fetchedGroups);
    if (!Array.isArray(fetchedGroups)) {
      throw new Error('Expected an array of groups');
    }
    const validGroups = fetchedGroups.filter(group => 
      group && typeof group === 'object' && Number.isInteger(group.id)
    );
    setGroups(validGroups);
    setError(null);
  } catch (err) {
    const errorMessage = err.response?.data?.detail
      ? Array.isArray(err.response.data.detail)
        ? err.response.data.detail.map(d => d.msg).join(', ')
        : err.response.data.detail
      : err.message || 'Failed to load groups';
    setError(errorMessage);
    if (err.response?.status === 401) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('userId');
      navigate('/auth-login');
    }
  } finally {
    setLoading(false);
  }
};

const handleUploadAvatar = async () => {
  const { groupId } = avatarModal;
  if (!Number.isInteger(groupId) || groupId <= 0 || !selectedFile) {
    setError('Invalid group ID or no file selected.');
    return;
  }

  try {
    setUploading(true);
    const response = await uploadFile(selectedFile, groupId);
    log('Upload Response:', response);
    const avatar_url = response.url || response.filename || response.avatar_url;
    if (!avatar_url) {
      throw new Error('Invalid avatar URL in API response');
    }
    // Refetch groups to ensure sync
    const fetchedGroups = await getGroups();
    log('Post-Upload Fetched Groups:', fetchedGroups);
    const validGroups = Array.isArray(fetchedGroups)
      ? fetchedGroups.filter(group => group && typeof group === 'object' && Number.isInteger(group.id))
      : [];
    setGroups(validGroups);
    setError(null);
    closeAvatarModal();
  } catch (err) {
    const errorMessage = err.response?.status === 422
      ? err.response.data.detail.map(d => d.msg).join(', ')
      : err.response?.status === 401
        ? 'Session expired. Please log in again.'
        : err.message || 'Failed to upload avatar';
    setError(errorMessage);
    if (err.response?.status === 401) {
      localStorage.removeItem('accessToken');
      localStorage.removeItem('userId');
      navigate('/auth-login');
    }
  } finally {
    setUploading(false);
  }
};

    fetchGroups();
  }, [navigate, token, userId]);

  // Cleanup debouncedSearch on unmount
  useEffect(() => {
    return () => {
      debouncedSearch.cancel();
    };
  }, []);

  const debouncedSearch = useCallback(
    debounce((value) => {
      setSearchTerm(value);
      setCurrentPage(1); // Reset to page 1 on search
    }, 300),
    []
  );

  const filteredGroups = useMemo(() => {
    return groups.filter(group =>
      group.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      group.description?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      group.id?.toString().includes(searchTerm)
    );
  }, [groups, searchTerm]);

  const totalPages = Math.ceil(filteredGroups.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentGroups = filteredGroups.slice(startIndex, endIndex);

  // Reset currentPage if it exceeds totalPages
  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const handlePageChange = (page) => {
    if (page >= 1 && page <= totalPages) {
      setCurrentPage(page);
    }
  };

  const handleItemsPerPageChange = (value) => {
    setItemsPerPage(value);
    setCurrentPage(1);
  };

  const renderPaginationItems = () => {
    const items = [];
    const maxPagesToShow = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxPagesToShow / 2));
    let endPage = Math.min(totalPages, startPage + maxPagesToShow - 1);

    if (endPage - startPage + 1 < maxPagesToShow) {
      startPage = Math.max(1, endPage - maxPagesToShow + 1);
    }

    for (let page = startPage; page <= endPage; page++) {
      items.push(
        <Pagination.Item
          key={page}
          active={page === currentPage}
          onClick={() => handlePageChange(page)}
        >
          {page}
        </Pagination.Item>
      );
    }

    return items;
  };

  const handleCreateGroup = () => {
    navigate('/groups/create');
  };

  const handleViewMembers = (groupId) => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }
    navigate(`/groups/${groupId}/members`);
  };

  const handleViewMessages = (groupId, groupName, avatar_url) => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }
    navigate(`/groups/${groupId}/messages`, { state: { groupName, avatar_url } });
  };

  const handleViewUsersNotInGroup = (groupId) => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }
    navigate(`/groups/${groupId}/users-not-in-group`);
  };

  const handleAddMembers = (groupId) => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }
    navigate(`/groups/${groupId}/add-members`);
  };

  const handleViewFiles = (groupId) => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }
    navigate(`/groups/${groupId}/files`);
  };

  const openAvatarModal = (groupId, groupName) => {
    setAvatarModal({ isOpen: true, groupId, groupName });
    setSelectedFile(null);
  };

  const closeAvatarModal = () => {
    setAvatarModal({ isOpen: false, groupId: null, groupName: '' });
    setSelectedFile(null);
    setError(null);
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (file && ['image/jpeg', 'image/png', 'image/jpg'].includes(file.type)) {
      if (file.size > 5 * 1024 * 1024) {
        setError('File size exceeds 5MB limit.');
        setSelectedFile(null);
        return;
      }
      setSelectedFile(file);
      setError(null);
    } else {
      setSelectedFile(null);
      setError('Please select a valid image file (JPEG, JPG, or PNG).');
    }
  };

  const handleUploadAvatar = async () => {
    const { groupId } = avatarModal;
    if (!groupId || isNaN(groupId) || !selectedFile) {
      setError('Invalid group ID or no file selected.');
      return;
    }

    try {
      setUploading(true);
      const response = await uploadFile(selectedFile, groupId);
      console.log('Upload Response:', response);
      const avatar_url = response.url || response.filename;
      if (!avatar_url) {
        throw new Error('Invalid avatar URL in API response');
      }
      // Update client-side state
      setGroups(prevGroups =>
        prevGroups.map(group =>
          group.id === groupId ? { ...group, avatar_url } : group
        )
      );
      // Sync with server
      const fetchedGroups = await getGroups();
      console.log('Post-Upload Fetched Groups:', fetchedGroups);
      const validGroups = Array.isArray(fetchedGroups)
        ? fetchedGroups.filter(group => group && typeof group === 'object' && 'id' in group)
        : [];
      setGroups(prevGroups => {
        return validGroups.map(newGroup => {
          const existingGroup = prevGroups.find(g => g.id === newGroup.id);
          return {
            ...newGroup,
            avatar_url: newGroup.avatar_url || existingGroup?.avatar_url || null,
          };
        });
      });
      setError(null);
      closeAvatarModal();
    } catch (err) {
      console.error('Upload Error:', err);
      setError(
        err.message.includes('Unauthorized') ? 'Session expired. Please log in again.' :
        err.message.includes('Resource not found') ? 'Avatar upload service unavailable.' :
        err.message || 'Failed to upload avatar. Please try again.'
      );
      if (err.message.includes('Unauthorized')) {
        localStorage.removeItem('accessToken');
        localStorage.removeItem('userId');
        navigate('/auth-login');
      }
    } finally {
      setUploading(false);
    }
  };

  if (loading) {
    return (
      <Container className="my-5 d-flex justify-content-center align-items-center" style={{ minHeight: '60vh' }}>
        <div className="text-center">
          <Spinner animation="border" variant="primary" style={{ width: '3rem', height: '3rem' }} />
          <p className="mt-3 text-muted">Loading groups...</p>
        </div>
      </Container>
    );
  }

  return (
    <Container className="py-4">
      <Row className="mb-4">
        <Col>
          <div className="d-flex justify-content-between align-items-center mt-5">
            <div>
              <h3 className="fw-bold mb-1 mt-2">Group Management</h3>
              <p className="text-muted mb-0">Manage your groups and members</p>
            </div>
            <Button
              variant="primary"
              onClick={handleCreateGroup}
              className="d-flex align-items-center"
              aria-label="Create a new group"
            >
              <i className="bi bi-plus-lg me-2" aria-hidden="true"></i> Create Group
            </Button>
          </div>
        </Col>
      </Row>

      <Row>
        <Col>
          <Card className="border-0 shadow-sm">
            <Card.Body className="p-4">
              <div className="d-flex justify-content-between align-items-center mb-4">
                <div>
                  <h5 className="fw-bold mb-1">All Groups</h5>
                  <small className="text-muted">
                    Showing {filteredGroups.length} {filteredGroups.length === 1 ? 'group' : 'groups'}
                  </small>
                </div>
                <div className="w-25">
                  <div className="input-group">
                    <span className="input-group-text bg-light border-end-0">
                      <i className="bi bi-search text-muted" aria-hidden="true"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search groups..."
                      onChange={(e) => debouncedSearch(e.target.value)}
                      aria-label="Search groups by name, description, or ID"
                    />
                  </div>
                </div>
              </div>

              {error && (
                <Alert
                  variant="danger"
                  className="border-0 bg-danger bg-opacity-10"
                  onClose={() => setError(null)}
                  dismissible
                >
                  <i className="bi bi-exclamation-triangle-fill me-2" aria-hidden="true"></i>
                  {error}
                </Alert>
              )}

              <div className="table-responsive">
                <Table hover className="mb-0">
                  <thead className="bg-light">
                    <tr>
                      <th scope="col">ID</th>
                      <th scope="col">Group Name</th>
                      <th scope="col">Description</th>
                      <th scope="col" className="text-end">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {currentGroups.length > 0 ? (
                      currentGroups.map((group) => (
                        <tr key={group.id}>
                          <td className="fw-semibold">#{group.id}</td>
                          <td>
                            <div className="d-flex align-items-center">
                              <div className="p-2 rounded me-3">
                                {group.avatar_url ? (
                                  <img
                                    src={group.avatar_url}
                                    alt={group.name || 'Group avatar'}
                                    style={{ width: '32px', height: '32px', borderRadius: '50%', objectFit: 'cover' }}
                                  />
                                ) : (
                                  <i className="bi bi-people-fill text-primary fs-4" aria-hidden="true"></i>
                                )}
                              </div>
                              <span className="fw-medium">{group.name || 'Unnamed Group'}</span>
                            </div>
                          </td>
                          <td>
                            <small className="text-muted">
                              {group.description || 'No description available'}
                            </small>
                          </td>
                          <td className="text-end">
                            <Button
                              variant="outline-primary"
                              size="sm"
                              onClick={() => handleViewMembers(group.id)}
                              className="me-2"
                              aria-label={`View members of ${group.name || 'group'}`}
                            >
                              <i className="bi bi-people me-1" aria-hidden="true"></i> Members
                            </Button>
                            <Button
                              variant="outline-primary"
                              size="sm"
                              onClick={() => handleViewUsersNotInGroup(group.id)}
                              className="me-2"
                              aria-label={`View users not in ${group.name || 'group'}`}
                            >
                              <i className="bi bi-person-x me-1" aria-hidden="true"></i> Non-Members
                            </Button>
                            <Button
                              variant="outline-success"
                              size="sm"
                              onClick={() => handleAddMembers(group.id)}
                              className="me-2"
                              aria-label={`Add members to ${group.name || 'group'}`}
                            >
                              <i className="bi bi-person-plus me-1" aria-hidden="true"></i> Add Members
                            </Button>
                            <Button
                              variant="outline-success"
                              size="sm"
                              onClick={() => handleViewMessages(group.id, group.name, group.avatar_url)}
                              className="me-2"
                              aria-label={`View messages for ${group.name || 'group'}`}
                            >
                              <i className="bi bi-chat me-1" aria-hidden="true"></i> Messages
                            </Button>
                            <Button
                              variant="outline-info"
                              size="sm"
                              onClick={() => handleViewFiles(group.id)}
                              className="me-2"
                              aria-label={`View files in ${group.name || 'group'}`}
                            >
                              <i className="bi bi-folder me-1" aria-hidden="true"></i> Files
                            </Button>
                            <Button
                              variant="outline-primary"
                              size="sm"
                              onClick={() => openAvatarModal(group.id, group.name)}
                              className="me-2"
                              aria-label={`Upload avatar for ${group.name || 'group'}`}
                            >
                              <i className="bi bi-image me-1" aria-hidden="true"></i> Upload Avatar
                            </Button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="4" className="text-center py-5">
                          <div className="py-3">
                            <i className="bi bi-people text-muted fs-1" aria-hidden="true"></i>
                            <p className="mt-2 text-muted">
                              {searchTerm ? 'No groups match your search.' : 'No groups found.'}
                            </p>
                            <Button
                              variant="primary"
                              size="sm"
                              className="mt-2"
                              onClick={searchTerm ? () => setSearchTerm('') : handleCreateGroup}
                              aria-label={searchTerm ? 'Clear search' : 'Create a new group'}
                            >
                              {searchTerm ? 'Clear search' : (
                                <>
                                  <i className="bi bi-plus-lg me-1" aria-hidden="true"></i> Create Group
                                </>
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </div>

              {filteredGroups.length > 0 && totalPages > 1 && (
                <div className="d-flex justify-content-between align-items-center mt-4">
                  <div>
                    <Dropdown>
                      <Dropdown.Toggle variant="outline-secondary" id="items-per-page">
                        Items per page: {itemsPerPage}
                      </Dropdown.Toggle>
                      <Dropdown.Menu>
                        {[5, 10, 20, 50].map((value) => (
                          <Dropdown.Item
                            key={value}
                            onClick={() => handleItemsPerPageChange(value)}
                            active={itemsPerPage === value}
                          >
                            {value}
                          </Dropdown.Item>
                        ))}
                      </Dropdown.Menu>
                    </Dropdown>
                  </div>
                  <Pagination className="mb-0">
                    <Pagination.First
                      onClick={() => handlePageChange(1)}
                      disabled={currentPage === 1}
                      aria-label="Go to first page"
                    />
                    <Pagination.Prev
                      onClick={() => handlePageChange(currentPage - 1)}
                      disabled={currentPage === 1}
                      aria-label="Go to previous page"
                    />
                    {renderPaginationItems()}
                    <Pagination.Next
                      onClick={() => handlePageChange(currentPage + 1)}
                      disabled={currentPage === totalPages}
                      aria-label="Go to next page"
                    />
                    <Pagination.Last
                      onClick={() => handlePageChange(totalPages)}
                      disabled={currentPage === totalPages}
                      aria-label="Go to last page"
                    />
                  </Pagination>
                </div>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>

      <Modal show={avatarModal.isOpen} onHide={closeAvatarModal} centered>
        <Modal.Header closeButton className="border-0">
          <Modal.Title className="fw-bold">Upload Group Avatar</Modal.Title>
        </Modal.Header>
        <Modal.Body className="py-4">
          <div className="text-center">
            <p className="mb-3">
              Upload an avatar for <strong>"{avatarModal.groupName}"</strong>
            </p>
            <Form.Group controlId="avatarUpload">
              <Form.Control
                type="file"
                accept="image/jpeg,image/jpg,image/png"
                onChange={handleFileChange}
                aria-label="Select an avatar image"
              />
              <Form.Text className="text-muted">
                Please select a JPEG, JPG, or PNG image (max 5MB).
              </Form.Text>
            </Form.Group>
            {error && (
              <Alert variant="danger" className="mt-3">
                {error}
              </Alert>
            )}
          </div>
        </Modal.Body>
        <Modal.Footer className="border-0">
          <Button variant="outline-secondary" onClick={closeAvatarModal} disabled={uploading}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={handleUploadAvatar}
            disabled={!selectedFile || uploading}
            aria-label="Upload selected avatar"
          >
            {uploading ? <Spinner size="sm" /> : 'Upload Avatar'}
          </Button>
        </Modal.Footer>
      </Modal>
    </Container>
  );
};

export default GroupListPage;