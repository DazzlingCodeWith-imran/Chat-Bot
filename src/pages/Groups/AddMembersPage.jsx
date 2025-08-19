import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Container, Row, Col, Card, Table, Button, Form, Spinner, Alert } from 'react-bootstrap';
import axios from 'axios';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

const AddMembersPage = () => {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const [users, setUsers] = useState([]);
  const [selectedUserIds, setSelectedUserIds] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('accessToken');

  const handleApiError = (err, navigate) => {
    if (err.code === 'ERR_NETWORK') {
      return 'Network error: Unable to connect to the server. Please check your connection or try again later.';
    }
    if (err.response?.status === 401) {
      localStorage.removeItem('accessToken');
      navigate('/auth-login');
      return 'Session expired. Please log in again.';
    }
    if (err.response?.status === 422) {
      const details = err.response.data.detail;
      if (Array.isArray(details)) {
        return details.map(e => e.msg).join(', ');
      }
      return 'Invalid group ID or input.';
    }
    if (err.response?.status === 404) {
      return 'Resource not found. Please check the group ID or try again.';
    }
    return err.response?.data?.detail || err.message || 'An unexpected error occurred.';
  };

  const fetchUsers = async () => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const response = await axios.get(`${BASE_URL}/groups/${groupId}/users_not_in_group`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!Array.isArray(response.data)) {
        setUsers([]);
        setError('Unexpected response format from server.');
        return;
      }
      setUsers(response.data);
      setError(null);
    } catch (err) {
      setError(handleApiError(err, navigate));
      setUsers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) {
      setError('No authentication token found. Please log in.');
      navigate('/auth-login');
      return;
    }

    fetchUsers();
  }, [navigate, token, groupId]);

  const filteredUsers = useMemo(() => {
    return users.filter(user =>
      user.first_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.last_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.id?.toString().includes(searchTerm)
    );
  }, [users, searchTerm]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedUserIds(filteredUsers.map(user => user.id));
    } else {
      setSelectedUserIds([]);
    }
  };

  const handleSelectUser = (userId) => {
    setSelectedUserIds(prev =>
      prev.includes(userId) ? prev.filter(id => id !== userId) : [...prev, userId]
    );
  };

  const handleAddMembers = async () => {
    if (!groupId || isNaN(groupId)) {
      setError('Invalid group ID.');
      return;
    }

    if (selectedUserIds.length === 0) {
      setError('Please select at least one user to add.');
      return;
    }

    try {
      setLoading(true);
      await axios.post(
        `${BASE_URL}/groups/add_members`,
        {
          group_id: Number(groupId),
          user_ids: selectedUserIds,
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );
      setSuccessMessage('Users successfully added to the group!');
      setError(null);
      setSelectedUserIds([]);
      setTimeout(() => setSuccessMessage(null), 5000);
      fetchUsers(); // Refresh the users list
    } catch (err) {
      setError(handleApiError(err, navigate));
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    navigate('/groups');
  };

  if (loading) {
    return (
      <Container className="my-5 d-flex justify-content-center align-items-center" style={{ minHeight: '80vh' }}>
        <div className="text-center">
          <Spinner animation="border" variant="primary" style={{ width: '3rem', height: '3rem' }} />
          <p className="mt-3 text-muted">Loading users...</p>
        </div>
      </Container>
    );
  }

  return (
    <Container fluid className="px-lg-5 px-md-3 my-5">
      <Row>
        <Col>
          <div className="d-flex justify-content-between align-items-center mb-4 mt-5">
            <div>
              <h4 className="fw-bold text-primary mb-0">Add Members</h4>
              <p className="text-muted">Add users to Group ID: {groupId}</p>
            </div>
            <Button
              variant="outline-secondary"
              onClick={handleBack}
              aria-label="Back to groups"
            >
              <i className="bi bi-arrow-left me-1"></i> Back to Groups
            </Button>
          </div>

          <Card className="border-0 shadow-sm">
            <Card.Body>
              <div className="d-flex justify-content-between align-items-center mb-4">
                <span className="text-muted">Available Users</span>
                <div className="w-25">
                  <div className="input-group">
                    <span className="input-group-text bg-light border-end-0">
                      <i className="bi bi-search text-muted"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search users..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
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
                  <i className="bi bi-exclamation-triangle-fill me-2"></i>
                  {error}
                </Alert>
              )}
              {successMessage && (
                <Alert
                  variant="success"
                  className="border-0 bg-success bg-opacity-10"
                  onClose={() => setSuccessMessage(null)}
                  dismissible
                >
                  <i className="bi bi-check-circle-fill me-2"></i>
                  {successMessage}
                </Alert>
              )}
              <div className="table-responsive rounded border">
                <Table hover className="mb-0">
                  <thead className="bg-light">
                    <tr>
                      <th className="text-nowrap ps-4">
                        <Form.Check
                          type="checkbox"
                          checked={selectedUserIds.length === filteredUsers.length && filteredUsers.length > 0}
                          onChange={handleSelectAll}
                          aria-label="Select all users"
                        />
                      </th>
                      <th className="text-nowrap">ID</th>
                      <th className="text-nowrap">Name</th>
                      <th className="text-nowrap">Email</th>
                      <th className="text-nowrap">Role</th>
                      <th className="text-nowrap text-end pe-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredUsers.length > 0 ? (
                      filteredUsers.map((user) => (
                        <tr key={user.id}>
                          <td className="ps-4">
                            <Form.Check
                              type="checkbox"
                              checked={selectedUserIds.includes(user.id)}
                              onChange={() => handleSelectUser(user.id)}
                              aria-label={`Select ${user.first_name} ${user.last_name}`}
                            />
                          </td>
                          <td className="fw-semibold">#{user.id}</td>
                          <td>
                            <div className="d-flex align-items-center">
                              <div className="bg-primary bg-opacity-10 p-2 rounded me-3">
                                <i className="bi bi-person-fill text-primary"></i>
                              </div>
                              <span className="fw-medium">
                                {user.first_name} {user.last_name}
                              </span>
                            </div>
                          </td>
                          <td>{user.email || 'No email'}</td>
                          <td>{user.role?.name || 'N/A'}</td>
                          <td className="text-end pe-4">
                            <Button
                              variant="outline-success"
                              size="sm"
                              onClick={() => {
                                setSelectedUserIds([user.id]);
                                handleAddMembers();
                              }}
                              className="px-3"
                              title="Add to Group"
                              aria-label={`Add ${user.first_name} ${user.last_name} to group`}
                            >
                              <i className="bi bi-person-plus me-1"></i> Add
                            </Button>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan="6" className="text-center py-5">
                          <div className="py-4">
                            <i className="bi bi-person-x text-muted fs-1 opacity-75"></i>
                            <p className="mt-3 text-muted fs-5">
                              {searchTerm ? 'No users found for this search.' : 'No users available to add.'}
                            </p>
                            <div className="d-flex justify-content-center gap-2">
                              {searchTerm && (
                                <Button
                                  variant="outline-primary"
                                  size="sm"
                                  onClick={() => setSearchTerm('')}
                                  aria-label="Clear search"
                                >
                                  Clear Search
                                </Button>
                              )}
                              <Button
                                variant="outline-secondary"
                                size="sm"
                                onClick={handleBack}
                                aria-label="Back to groups"
                              >
                                Back to Groups
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </Table>
              </div>
              {filteredUsers.length > 0 && (
                <div className="d-flex justify-content-end mt-4">
                  <Button
                    variant="primary"
                    onClick={handleAddMembers}
                    disabled={selectedUserIds.length === 0 || loading}
                    aria-label="Add selected members"
                  >
                    {loading ? (
                      <>
                        <Spinner
                          as="span"
                          animation="border"
                          size="sm"
                          role="status"
                          aria-hidden="true"
                          className="me-2"
                        />
                        Adding...
                      </>
                    ) : (
                      <>
                        <i className="bi bi-person-plus-fill me-1"></i> Add Selected Members
                      </>
                    )}
                  </Button>
                </div>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

export default AddMembersPage;