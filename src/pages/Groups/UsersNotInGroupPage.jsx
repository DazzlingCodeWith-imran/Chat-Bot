import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Container, Row, Col, Card, Table, Button, Spinner, Alert, Form } from 'react-bootstrap';
import axios from 'axios';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';

const BASE_URL = import.meta.env.VITE_API_BASE_URL;

const UsersNotInGroupPage = () => {
  const navigate = useNavigate();
  const { groupId } = useParams();
  const [users, setUsers] = useState([]);
  const [groups, setGroups] = useState([]);
  const [selectedGroupId, setSelectedGroupId] = useState(groupId || '');
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const token = localStorage.getItem('accessToken');

  const handleApiError = (err, navigate) => {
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
      return 'Invalid input.';
    }
    return err.response?.data?.detail || err.message || 'An unexpected error occurred.';
  };

  const fetchGroups = async () => {
    try {
      const response = await axios.get(`${BASE_URL}/groups/`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!Array.isArray(response.data)) {
        setGroups([]);
        setError('Unexpected groups response format.');
        return;
      }
      setGroups(response.data);
    } catch (err) {
      setError(handleApiError(err, navigate));
    }
  };

  const fetchUsersNotInGroup = async () => {
    if (!selectedGroupId || isNaN(selectedGroupId)) {
      setError('Please select a valid group.');
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const response = await axios.get(`${BASE_URL}/groups/${selectedGroupId}/users_not_in_group`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!Array.isArray(response.data)) {
        setUsers([]);
        setError('Unexpected users response format.');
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

    // Sync selectedGroupId with groupId from URL
    if (groupId && groupId !== selectedGroupId) {
      setSelectedGroupId(groupId);
    }

    fetchGroups();
    if (selectedGroupId && !isNaN(selectedGroupId)) {
      fetchUsersNotInGroup();
    } else {
      setLoading(false);
    }
  }, [navigate, token, groupId, selectedGroupId]);

  const handleGroupSelect = (e) => {
    const newGroupId = e.target.value;
    setSelectedGroupId(newGroupId);
    if (newGroupId) {
      navigate(`/groups/${newGroupId}/users-not-in-group`);
    }
  };

  const handleBack = () => {
    if (!selectedGroupId || isNaN(selectedGroupId)) {
      navigate('/groups');
      return;
    }
    navigate(`/groups/${selectedGroupId}/members`);
  };

  const handleBackToGroups = () => {
    navigate('/groups');
  };

  const handleAddToGroup = useCallback(async (userId) => {
    if (!selectedGroupId || isNaN(selectedGroupId)) {
      setError('Please select a valid group.');
      return;
    }

    try {
      await axios.post(
        `${BASE_URL}/groups/add_members`,
        { group_id: Number(selectedGroupId), user_ids: [userId] },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
        }
      );
      setUsers(prevUsers => prevUsers.filter(user => user.id !== userId));
      setSuccessMessage('User successfully added to group!');
      setError(null);
      setTimeout(() => setSuccessMessage(null), 5000);
    } catch (err) {
      setError(handleApiError(err, navigate));
    }
  }, [selectedGroupId, token, navigate]);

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

  if (!selectedGroupId || isNaN(selectedGroupId)) {
    return (
      <Container fluid className="px-lg-5 px-md-3 my-5">
        <Row>
          <Col>
            <div className="d-flex justify-content-between align-items-center mb-4">
              <h4 className="fw-bold text-primary mb-0">Available Users</h4>
              <Button
                variant="outline-secondary"
                onClick={handleBackToGroups}
              >
                <i className="bi bi-arrow-left me-1"></i> Back to Groups
              </Button>
            </div>
            <Card className="border-0 shadow-sm">
              <Card.Body>
                <span className="text-muted d-block mb-3">Select a Group</span>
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
                {groups.length === 0 ? (
                  <div className="text-center py-4">
                    <i className="bi bi-people text-muted fs-1 opacity-75"></i>
                    <p className="mt-3 text-muted fs-5">No groups available.</p>
                    <Button
                      variant="outline-primary"
                      size="sm"
                      onClick={() => navigate('/groups/create')}
                    >
                      Create Group
                    </Button>
                  </div>
                ) : (
                  <Form.Group className="mb-3" controlId="groupSelect">
                    <Form.Label>Select Group</Form.Label>
                    <Form.Select
                      value={selectedGroupId || ''}
                      onChange={handleGroupSelect}
                      aria-label="Select a group"
                    >
                      <option value="">-- Select a Group --</option>
                      {groups.map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name} (ID: {group.id})
                        </option>
                      ))}
                    </Form.Select>
                  </Form.Group>
                )}
              </Card.Body>
            </Card>
          </Col>
        </Row>
      </Container>
    );
  }

  return (
    <Container fluid className="px-lg-5 px-md-3 my-5">
      <Row>
        <Col>
          <div className="d-flex justify-content-between align-items-center mb-4 mt-5">
            <div>
              <h4 className="fw-bold text-primary mb-0">Available Users</h4>
              <p className="text-muted">Users not in Group ID: {selectedGroupId}</p>
            </div>
            <Button
              variant="outline-secondary"
              onClick={handleBack}
              aria-label="Back to members"
            >
              <i className="bi bi-arrow-left me-1"></i> Back to Members
            </Button>
          </div>

          <Card className="border-0 shadow-sm">
            <Card.Body>
              <span className="text-muted d-block mb-3">Users Available to Add</span>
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
                      <th className="text-nowrap ps-4">ID</th>
                      <th className="text-nowrap">Name</th>
                      <th className="text-nowrap">Email</th>
                      <th className="text-nowrap">Role</th>
                      <th className="text-nowrap text-end pe-4">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.length > 0 ? (
                      users.map((user) => (
                        <tr key={user.id}>
                          <td className="fw-semibold ps-4">#{user.id}</td>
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
                              onClick={() => handleAddToGroup(user.id)}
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
                        <td colSpan="5" className="text-center py-5">
                          <div className="py-4">
                            <i className="bi bi-person-x text-muted fs-1 opacity-75"></i>
                            <p className="mt-3 text-muted fs-5">No users available to add.</p>
                            <div className="d-flex justify-content-center gap-2">
                              <Button
                                variant="outline-primary"
                                size="sm"
                                onClick={handleBack}
                                aria-label="Back to members"
                              >
                                Back to Members
                              </Button>
                              <Button
                                variant="outline-secondary"
                                size="sm"
                                onClick={handleBackToGroups}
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
            </Card.Body>
          </Card>
        </Col>
      </Row>
    </Container>
  );
};

export default UsersNotInGroupPage;