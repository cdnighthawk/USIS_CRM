import React, { useState } from 'react';
import { Button, Dialog, DialogTitle, DialogContent, List, ListItem, ListItemText, IconButton, TextField, Typography } from '@mui/material';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import axios from 'axios';

interface Props {
  savedSearches: { name: string; query: string }[];
  setSavedSearches: (searches: { name: string; query: string }[]) => void;
}

const SavedSearches: React.FC<Props> = ({ savedSearches, setSavedSearches }) => {
  const [open, setOpen] = useState(false);
  const [editIndex, setEditIndex] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [previewResults, setPreviewResults] = useState<any[]>([]);

  const handleOpen = () => setOpen(true);
  const handleClose = () => {
    setOpen(false);
    setEditIndex(null);
    setEditName('');
    setPreviewResults([]);
  };

  const handleDelete = (index: number) => {
    setSavedSearches(savedSearches.filter((_, i) => i !== index));
  };

  const handleEdit = (index: number, name: string) => {
    setEditIndex(index);
    setEditName(name);
  };

  const handleSaveEdit = () => {
    if (editIndex !== null) {
      const updated = [...savedSearches];
      updated[editIndex] = { ...updated[editIndex], name: editName };
      setSavedSearches(updated);
      setEditIndex(null);
      setEditName('');
    }
  };

  const handlePreview = async (query: string) => {
    try {
      const res = await axios.get(`/api/projects?search=${encodeURIComponent(query)}`);
      setPreviewResults(res.data.slice(0, 3));
    } catch (err) {
      console.error('Preview failed', err);
    }
  };

  return (
    <>
      <Button onClick={handleOpen}>View Saved Searches</Button>
      <Dialog open={open} onClose={handleClose}>
        <DialogTitle>Saved Searches</DialogTitle>
        <DialogContent>
          <List>
            {savedSearches.map((search, index) => (
              <ListItem key={index}>
                {editIndex === index ? (
                  <>
                    <TextField
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      label="Search Name"
                    />
                    <Button onClick={handleSaveEdit}>Save</Button>
                  </>
                ) : (
                  <>
                    <ListItemText
                      primary={search.name}
                      secondary={search.query}
                      onClick={() => handlePreview(search.query)}
                    />
                    <IconButton onClick={() => handleEdit(index, search.name)}>
                      <EditIcon />
                    </IconButton>
                    <IconButton onClick={() => handleDelete(index)}>
                      <DeleteIcon />
                    </IconButton>
                  </>
                )}
              </ListItem>
            ))}
          </List>
          {previewResults.length > 0 && (
            <>
              <Typography>Preview (Top 3):</Typography>
              <List>
                {previewResults.map((project) => (
                  <ListItem key={project.project_id}>
                    <ListItemText primary={`${project.name} (${project.number}) - ${project.location}`} />
                  </ListItem>
                ))}
              </List>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
};

export default SavedSearches;